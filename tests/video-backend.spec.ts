import { test, expect, type Page } from './fixtures'
import { readFile } from 'node:fs/promises'
import { createWidget, parseWidget } from '../src/core/widgets'
import { createVideoSettings, rtspSource } from '../src/core/video'
const deviceId = '34020000001110000001',
  channelId = '34020000001320000001'
const video = (page: Page) => page.locator('[data-widget-kind="video"]')
async function seed(page: Page, config: Record<string, unknown> = {}, count = 1) {
  const widget = parseWidget({
    ...createWidget('video', '库界办公室监控'),
    video: {
      ...createVideoSettings(),
      sourceKind: 'gb',
      deviceId,
      deviceName: '库界办公室NVR',
      channelId,
      channelName: '办公室摄像头',
      ...config,
    },
  })
  await page.addInitScript(
    ({ widget, count }) => {
      if (!localStorage.getItem('video-backend-seeded')) {
        localStorage.setItem('video-backend-seeded', '1')
        localStorage.setItem(
          'xutu-studio.project.v1',
          JSON.stringify({
            schema: 'xutu-studio',
            version: 1,
            id: 'backend-video',
            name: '后台视频测试',
            activePageId: 'main',
            pages: [
              {
                id: 'main',
                name: '监控画布',
                data: {
                  width: 1280,
                  height: 720,
                  scale: 1,
                  x: 0,
                  y: 0,
                  origin: { x: 0, y: 0 },
                  pens: Array.from({ length: count }, (_, index) => ({
                    id: 'video' + index,
                    name: 'studioWidget',
                    label: '监控视频',
                    x: 40 + index * 590,
                    y: 40,
                    width: 560,
                    height: 340,
                    widget,
                  })),
                },
              },
            ],
          }),
        )
      }
      localStorage.setItem('xutu-studio.inspector-layout.v2', JSON.stringify({ mode: 'docked' }))
    },
    { widget, count },
  )
  await page.goto('/')
  await expect(video(page)).toHaveCount(count)
}
async function backend(page: Page) {
  const calls: Array<{ path: string; body: any; headers: Record<string, string> }> = []
  const mediaHeaders: Record<string, string>[] = []
  let serial = 0,
    expire = false,
    hold = false,
    answer = ''
  let resolveOpen: (() => void) | undefined
  const session = (handle: string, protocol = 'HTTP_FLV') => ({
    streamHandle: handle,
    outputProtocol: protocol,
    playUrl:
      protocol === 'WS_FLV'
        ? 'ws://localhost:18991/live.flv'
        : protocol === 'WEBRTC'
        ? '/camera-media/webrtc'
        : protocol === 'HLS'
        ? '/camera-media/stream.m3u8'
        : '/camera-media/sample.flv',
    status: 'PLAYING',
    heartbeatIntervalSeconds: 1,
    leaseExpireTime: new Date(Date.now() + 60000).toISOString(),
  })
  const sessions = new Map<string, ReturnType<typeof session>>()
  await page.route('**/api/video/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace('/api', '')
    const body = route.request().postData() ? route.request().postDataJSON() : {}
    calls.push({ path, body, headers: route.request().headers() })
    if (path.endsWith('/queryDevicePage'))
      return route.fulfill({
        contentType: 'application/json',
        body: `{"code":200,"data":{"rows":[{"id":"database-device-key","deviceId":${deviceId},"name":"库界办公室NVR","status":"ONLINE"},{"id":"db2","deviceId":"34020000001110000002","name":"第二台NVR","status":"OFFLINE"}],"total":2}}`,
      })
    if (path.includes('/queryChannelPage/'))
      return route.fulfill({
        contentType: 'application/json',
        body: `{"code":200,"data":{"rows":[{"id":"database-channel-key","deviceId":"${deviceId}","channelId":${channelId},"name":"办公室摄像头","status":"ON"}],"total":1}}`,
      })
    if (path.includes('/openChannelPreview/') || path.endsWith('/openRtsp')) {
      const current = session('own-viewer-' + ++serial, body.outputProtocol)
      sessions.set(current.streamHandle, current)
      if (hold)
        await new Promise<void>((resolve) => {
          resolveOpen = resolve
        })
      return route.fulfill({ json: { code: 200, data: current } })
    }
    if (path.endsWith('/heartbeatPreviewSessions'))
      return route.fulfill({
        json: {
          code: 200,
          data: body.streamHandles.map((handle: string) => ({
            streamHandle: handle,
            success: !expire,
            session: expire ? null : sessions.get(handle),
            errorCode: expire ? 'EXPIRED' : null,
          })),
        },
      })
    if (path.endsWith('/heartbeatStreams'))
      return route.fulfill({
        json: {
          code: 200,
          data: {
            items: body.streamHandles.map((handle: string) => ({
              streamHandle: handle,
              accepted: !expire,
              status: expire ? 'EXPIRED' : 'PLAYING',
              leaseExpireTime: new Date(Date.now() + 60000).toISOString(),
            })),
          },
        },
      })
    if (path.includes('/queryPreviewSession/') || path.includes('/queryStreamSession/')) {
      const handle = path.split('/').pop()!
      return route.fulfill({
        json: {
          code: 200,
          data: { ...sessions.get(handle), status: expire ? 'EXPIRED' : 'PLAYING' },
        },
      })
    }
    return route.fulfill({ json: { code: 200, data: {} } })
  })
  await page.route('**/camera-media/**', async (route) => {
    const name = new URL(route.request().url()).pathname.split('/').pop()!
    mediaHeaders.push(route.request().headers())
    if (name === 'webrtc') {
      answer = route.request().postData() || ''
      return route.fulfill({ json: { code: -1, msg: 'test signaling rejection' } })
    }
    const file = name.endsWith('.ts') ? name + '.bin' : name
    if (!/^(sample\.flv|stream\.m3u8|stream\d\.ts\.bin)$/.test(file))
      return route.fulfill({ status: 404 })
    return route.fulfill({
      contentType: name.endsWith('.flv')
        ? 'video/x-flv'
        : name.endsWith('.m3u8')
        ? 'application/vnd.apple.mpegurl'
        : 'video/mp2t',
      body: await readFile(new URL('./fixtures/video/' + file, import.meta.url)),
    })
  })
  return {
    calls,
    mediaHeaders,
    expire: () => {
      expire = true
    },
    hold: () => {
      hold = true
    },
    finish: () => {
      hold = false
      resolveOpen?.()
    },
    offer: () => answer,
  }
}
const opens = (mock: Awaited<ReturnType<typeof backend>>) =>
  mock.calls.filter(
    (call) => call.path.includes('/openChannelPreview/') || call.path.endsWith('/openRtsp'),
  )
const closes = (mock: Awaited<ReturnType<typeof backend>>) =>
  mock.calls.filter(
    (call) => call.path.endsWith('/closePreviewSession') || call.path.endsWith('/closeStream'),
  )
async function selectVideo(page: Page) {
  await page.evaluate(() => {
    const m = (window as any).meta2d
    m.active([m.store.data.pens[0]])
  })
  await page.locator('.property-tabs .n-tabs-tab').filter({ hasText: '数据' }).click()
  return page.locator('.video-properties:not(.is-embedded)')
}

test('国标配置选择后台设备/通道，按国标编号播放 FLV，保存不包含播放租约', async ({
  page,
}, testInfo) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const mock = await backend(page)
  await seed(page, { deviceId: '', deviceName: '', channelId: '', channelName: '' })
  const panel = await selectVideo(page)
  await expect(panel.getByTestId('video-source-kind')).toContainText('国标设备管理')
  await panel.getByTestId('video-gb-device').click()
  await page.getByText('库界办公室NVR（在线）', { exact: true }).click()
  await panel.getByTestId('video-gb-channel').click()
  await page.getByText('办公室摄像头（在线）', { exact: true }).click()
  await expect(video(page)).toContainText('办公室摄像头')
  expect(
    mock.calls.some((call) => call.path === '/video/gb28181/queryChannelPage/' + deviceId),
  ).toBe(true)
  expect(opens(mock)).toHaveLength(0)
  await page.screenshot({
    path: testInfo.outputPath('gb-video-settings.png'),
    animations: 'disabled',
  })
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect
    .poll(() =>
      video(page)
        .locator('video')
        .evaluate((el) => (el as HTMLVideoElement).currentTime),
    )
    .toBeGreaterThan(0)
  expect(opens(mock)).toHaveLength(1)
  expect(opens(mock)[0]).toMatchObject({
    path: '/video/gb28181/openChannelPreview/' + channelId,
    body: { outputProtocol: 'HTTP_FLV', rtpMode: 'UDP' },
  })
  expect(opens(mock)[0]!.headers.authorization).toBe('Bearer test-session-token')
  expect(mock.mediaHeaders.every((headers) => !headers.authorization)).toBe(true)
  await page.getByRole('button', { name: '返回编辑', exact: true }).click()
  await expect.poll(() => closes(mock).length).toBe(1)
  expect(closes(mock)[0]!.body).toEqual({ streamHandle: 'own-viewer-1' })
  await page.getByRole('button', { name: '保存', exact: true }).click()
  const saved = await page.evaluate(() => localStorage.getItem('xutu-studio.project.v1')!)
  expect(saved).not.toContain('own-viewer-1')
  expect(saved).not.toContain('/camera-media/')
  await page.reload()
  await expect(video(page)).toBeVisible()
  const value = await page.evaluate(() => (window as any).meta2d.store.data.pens[0].widget.video)
  expect(value).toMatchObject({
    sourceKind: 'gb',
    deviceId,
    channelId,
    deviceName: '库界办公室NVR',
    channelName: '办公室摄像头',
  })
  expect(errors).toEqual([])
})

test('第三方 RTSP 按后台表单填写地址/输出协议/传输/来源编码并播放 HLS', async ({
  page,
}, testInfo) => {
  const mock = await backend(page)
  await seed(page, { deviceId: '', channelId: '' })
  const panel = await selectVideo(page)
  await panel.getByTestId('video-source-kind').click()
  await page.getByText('第三方 RTSP 流播放', { exact: true }).click()
  await panel.getByLabel('RTSP 地址', { exact: true }).fill('rtsp://camera.example/live')
  await panel.getByTestId('video-output-protocol').click()
  await page.getByText('HLS', { exact: true }).click()
  await panel.getByTestId('video-rtsp-transport').click()
  await page.locator('.n-base-select-option').filter({ hasText: /^UDP$/ }).click()
  await panel.getByRole('textbox', { name: '视频来源编码', exact: true }).fill('office-main')
  await panel.getByLabel('RTSP 地址', { exact: true }).click()
  expect(opens(mock)).toHaveLength(0)
  await page.screenshot({
    path: testInfo.outputPath('rtsp-video-settings.png'),
    animations: 'disabled',
  })
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect
    .poll(() =>
      video(page)
        .locator('video')
        .evaluate((el) => (el as HTMLVideoElement).currentTime),
    )
    .toBeGreaterThan(0)
  expect(opens(mock)[0]).toMatchObject({
    path: '/video/stream/openRtsp',
    body: {
      rtspUrl: 'rtsp://camera.example/live',
      outputProtocol: 'HLS',
      transport: 'UDP',
      preferredStreamCode: 'office-main',
    },
  })
  await page.getByRole('button', { name: '返回编辑', exact: true }).click()
  await expect.poll(() => closes(mock).length).toBe(1)
  expect(closes(mock)[0]!.path).toBe('/video/stream/closeStream')
})

test('WebSocket-FLV 使用后台返回地址实际播放', async ({ page }) => {
  const mock = await backend(page)
  const bytes = await readFile(new URL('./fixtures/video/sample.flv', import.meta.url))
  await page.routeWebSocket('ws://localhost:18991/live.flv', (socket) => socket.send(bytes))
  await seed(page, {
    sourceKind: 'rtsp',
    rtspUrl: 'rtsps://camera.example/live',
    outputProtocol: 'WS_FLV',
  })
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect
    .poll(() =>
      video(page)
        .locator('video')
        .evaluate((el) => (el as HTMLVideoElement).currentTime),
    )
    .toBeGreaterThan(0)
  await page.getByRole('button', { name: '返回编辑', exact: true }).click()
  await expect.poll(() => closes(mock).length).toBe(1)
})

test('按后台间隔续租，租约过期停止播放并只关闭本组件句柄', async ({ page }) => {
  const mock = await backend(page)
  await page.clock.install()
  await seed(page)
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect
    .poll(() => mock.calls.filter((call) => call.path.endsWith('/heartbeatPreviewSessions')).length)
    .toBe(1)
  mock.expire()
  await page.clock.fastForward(1100)
  await expect(video(page).getByRole('alert')).toContainText('观看会话不可用')
  await expect.poll(() => closes(mock).length).toBe(1)
  await expect(video(page).locator('video')).toHaveCount(0)
  expect(opens(mock)).toHaveLength(1)
  await page.getByRole('button', { name: '返回编辑', exact: true }).click()
  const heartbeats = mock.calls.filter((call) => call.path.includes('/heartbeat')).length
  await page.clock.fastForward(5000)
  expect(mock.calls.filter((call) => call.path.includes('/heartbeat')).length).toBe(heartbeats)
})

test('退出预览后才返回的成功打开结果会释放，不再续租', async ({ page }) => {
  const mock = await backend(page)
  mock.hold()
  await seed(page)
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect.poll(() => opens(mock).length).toBe(1)
  await expect(video(page)).toContainText('正在申请后台播放')
  await page.getByRole('button', { name: '返回编辑', exact: true }).click()
  mock.finish()
  await expect.poll(() => closes(mock).length).toBe(1)
  expect(closes(mock)[0]!.body.streamHandle).toBe('own-viewer-1')
  expect(mock.calls.some((call) => call.path.includes('/heartbeat'))).toBe(false)
  await expect(video(page).locator('video')).toHaveCount(0)
})

test('同一通道的两个组件各自持有并释放独立观看会话', async ({ page }) => {
  const mock = await backend(page)
  await seed(page, {}, 2)
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect.poll(() => opens(mock).length).toBe(2)
  await expect
    .poll(() => mock.calls.filter((call) => call.path.includes('/heartbeat')).length)
    .toBeGreaterThanOrEqual(2)
  await page.getByRole('button', { name: '返回编辑', exact: true }).click()
  await expect.poll(() => closes(mock).length).toBe(2)
  expect(new Set(closes(mock).map((call) => call.body.streamHandle))).toEqual(
    new Set(['own-viewer-1', 'own-viewer-2']),
  )
})

test('WebRTC 使用后台信令格式且不带后台 Authorization', async ({ page }) => {
  const mock = await backend(page)
  await seed(page, { outputProtocol: 'WEBRTC', retryCount: 0 })
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect.poll(() => mock.offer()).toContain('v=0')
  expect(mock.mediaHeaders[0]!.authorization).toBeUndefined()
  expect(mock.mediaHeaders[0]!.referer).toBeUndefined()
  await expect(video(page).getByRole('alert')).toBeVisible()
  await page.getByRole('button', { name: '返回编辑', exact: true }).click()
  await expect.poll(() => closes(mock).length).toBe(1)
})

test('RTSP 地址校验保留合法摄像头参数，拒绝跨协议和多路输入', () => {
  expect(rtspSource('rtsp://user:pass@camera.example/live?channel=1')).toBe(
    'rtsp://user:pass@camera.example/live?channel=1',
  )
  expect(() => rtspSource('https://camera.example/live')).toThrow()
  expect(() => rtspSource('rtsp://camera/live\nrtsp://camera/second')).toThrow()
})
