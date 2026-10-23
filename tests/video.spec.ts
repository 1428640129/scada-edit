import { test, expect, type Page } from './fixtures'
import { readFile } from 'node:fs/promises'
import { createWidget, parseWidget } from '../src/core/widgets'
import { createVideoSettings, parseVideoSettings, videoProtocol } from '../src/core/video'
const host = (page: Page) => page.locator('[data-widget-kind="video"]')

async function mediaRoutes(page: Page) {
  const requests: string[] = [],
    headers: Record<string, string>[] = []
  await page.route('**/monitor/**', async (route) => {
    const name = new URL(route.request().url()).pathname.split('/').pop()!
    requests.push(name)
    headers.push(route.request().headers())
    if (name === 'bad.m3u8') return route.fulfill({ status: 404, body: 'Not found' })
    if (name === 'platform')
      return route.fulfill({ contentType: 'text/html', body: '<!doctype html><p>监控平台画面</p>' })
    if (!/^(sample\.mp4|stream\.m3u8|stream\d\.ts)$/.test(name))
      return route.fulfill({ status: 404 })
    const file = name.endsWith('.ts') ? name + '.bin' : name
    await route.fulfill({
      contentType: name.endsWith('.mp4')
        ? 'video/mp4'
        : name.endsWith('.m3u8')
        ? 'application/vnd.apple.mpegurl'
        : 'video/mp2t',
      body: await readFile(new URL('./fixtures/video/' + file, import.meta.url)),
    })
  })
  return { requests, headers }
}
async function seed(page: Page, source: string, extra: Record<string, unknown> = {}) {
  const widget = parseWidget({
    ...createWidget('video', '机房监控'),
    video: { ...createVideoSettings(), sourceKind: 'direct', source, ...extra },
  })
  await page.addInitScript((widget) => {
    localStorage.setItem(
      'xutu-studio.project.v1',
      JSON.stringify({
        schema: 'xutu-studio',
        version: 1,
        id: 'video-test',
        name: '监控测试',
        activePageId: 'page1',
        pages: [
          {
            id: 'page1',
            name: '监控画布',
            data: {
              width: 1280,
              height: 720,
              scale: 1,
              x: 0,
              y: 0,
              origin: { x: 0, y: 0 },
              pens: [
                {
                  id: 'video1',
                  name: 'studioWidget',
                  label: '监控视频',
                  x: 40,
                  y: 40,
                  width: 560,
                  height: 340,
                  widget,
                },
              ],
            },
          },
        ],
      }),
    )
    localStorage.setItem('xutu-studio.inspector-layout.v2', JSON.stringify({ mode: 'docked' }))
  }, widget)
  await page.goto('/')
  await expect(host(page)).toBeVisible()
}

test('监控视频配置校验、旧版地址转换及设置可序列化', async ({ page }) => {
  expect(videoProtocol(parseVideoSettings({ source: '/stream.m3u8?token=abc' }))).toBe('hls')
  expect(videoProtocol(parseVideoSettings({ source: 'https://example.com/video.mp4' }))).toBe(
    'native',
  )
  for (const source of [
    'javascript:alert(1)',
    'rtsp://camera/live',
    'https://user:pass@example.com/live',
    '//example.com/live',
  ])
    expect(() => parseVideoSettings({ source })).toThrow()
  expect(() => parseVideoSettings({ source: 'https://example.com/live', retryCount: 11 })).toThrow()
  await page.goto('/')
  const widget = await page.evaluate(async () => {
    const modulePath = '/src/core/legacy-page.ts'
    const { legacyPageToMeta2d } = await import(/* @vite-ignore */ modulePath)
    const converted = legacyPageToMeta2d({
      canvasCfg: { width: 1920, height: 1080 },
      json: [
        {
          id: 'old-video',
          tag: 'sys-media-vue',
          type: 'vue',
          title: '旧监控',
          props: {
            videoSrc: { val: 'https://example.com/live.m3u8' },
            retryCount: { val: 5 },
            delayTime: { val: 5000 },
          },
          binfo: { left: 20, top: 30, width: 560, height: 340 },
        },
      ],
    })
    return converted.data.pens[0].widget
  })
  expect(widget).toMatchObject({
    kind: 'video',
    video: { source: 'https://example.com/live.m3u8', retryCount: 5, retryDelay: 5 },
  })
  expect(parseWidget(JSON.parse(JSON.stringify(widget)))).toEqual(widget)
})

test('从组件库添加监控视频、配置 MP4、实际播放及保存重开', async ({ page }, testInfo) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const media = await mediaRoutes(page)
  await page.addInitScript(() =>
    localStorage.setItem('xutu-studio.inspector-layout.v2', JSON.stringify({ mode: 'docked' })),
  )
  await page.goto('/')
  await page.locator('.page-tabs').getByRole('button', { name: '空白画布', exact: true }).click()
  await page.getByRole('textbox', { name: '搜索资源' }).fill('监控视频')
  await page.getByRole('button', { name: '添加监控视频', exact: true }).click()
  await expect(host(page)).toContainText('在右侧选择国标设备与通道')
  await page.getByTestId('video-source-kind').click()
  await page.getByText('直接播放地址', { exact: true }).click()
  await expect(host(page)).toContainText('在右侧粘贴视频地址')
  await page.getByRole('textbox', { name: '组件标题', exact: true }).fill('设备间监控')
  await page.getByRole('textbox', { name: '监控视频地址', exact: true }).fill('/monitor/sample.mp4')
  await page.getByRole('textbox', { name: '组件标题', exact: true }).click()
  await expect(host(page)).toContainText('视频地址已配置')
  expect(media.requests).toEqual([])
  await page.locator('.property-tabs .n-tabs-tab').filter({ hasText: '数据' }).click()
  await expect(
    page
      .locator('.video-properties:not(.is-embedded)')
      .getByRole('textbox', { name: '监控视频地址', exact: true }),
  ).toHaveValue('/monitor/sample.mp4')
  await page.screenshot({
    path: testInfo.outputPath('monitor-video-editor.png'),
    animations: 'disabled',
  })
  await page.getByRole('button', { name: '预览', exact: true }).click()
  const video = host(page).locator('video')
  await expect
    .poll(() => video.evaluate((el) => (el as HTMLVideoElement).currentTime))
    .toBeGreaterThan(0)
  await expect(video).toHaveAttribute('controls', '')
  expect(await video.evaluate((el) => (el as HTMLVideoElement).muted)).toBe(true)
  await expect(host(page).locator('.video-state')).toHaveText('正在播放')
  const element = await video.elementHandle()
  await page.getByRole('button', { name: '返回编辑', exact: true }).click()
  await expect(video).toHaveCount(0)
  expect(
    await element!.evaluate((el) => ({
      paused: (el as HTMLVideoElement).paused,
      src: el.getAttribute('src'),
    })),
  ).toEqual({ paused: true, src: null })
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.reload()
  await expect(host(page)).toContainText('设备间监控')
  const saved = await page.evaluate(() => (window as any).meta2d.store.data.pens[0].widget.video)
  expect(saved).toMatchObject({ source: '/monitor/sample.mp4', autoplay: true, muted: true })
  expect(errors).toEqual([])
})

test('HLS 清单和视频分片实际播放，退出预览释放播放器', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const media = await mediaRoutes(page)
  await seed(page, '/monitor/stream.m3u8')
  expect(media.requests).toEqual([])
  await page.getByRole('button', { name: '预览', exact: true }).click()
  const video = host(page).locator('video')
  await expect
    .poll(() => video.evaluate((el) => (el as HTMLVideoElement).currentTime))
    .toBeGreaterThan(0)
  expect(media.requests).toContain('stream.m3u8')
  expect(media.requests.some((path) => path.endsWith('.ts'))).toBe(true)
  const element = await video.elementHandle()
  await page.getByRole('button', { name: '返回编辑', exact: true }).click()
  await expect(video).toHaveCount(0)
  expect(
    await element!.evaluate((el) => ({
      paused: (el as HTMLVideoElement).paused,
      src: el.getAttribute('src'),
    })),
  ).toEqual({ paused: true, src: null })
  expect(errors).toEqual([])
})

test('HLS 失败重连有上限，返回编辑会取消待执行重连', async ({ page }) => {
  const media = await mediaRoutes(page)
  await page.clock.install()
  await seed(page, '/monitor/bad.m3u8', { retryCount: 1, retryDelay: 1 })
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect(host(page).locator('.monitor-video')).toHaveAttribute(
    'data-playback-state',
    'retrying',
  )
  expect(media.requests).toHaveLength(1)
  await page.clock.fastForward(1100)
  await expect(host(page).getByRole('alert')).toContainText('视频暂时无法播放')
  expect(media.requests).toHaveLength(2)
  await host(page).getByRole('button', { name: '重新连接视频', exact: true }).click()
  await expect(host(page).locator('.monitor-video')).toHaveAttribute(
    'data-playback-state',
    'retrying',
  )
  expect(media.requests).toHaveLength(3)
  await page.getByRole('button', { name: '返回编辑', exact: true }).click()
  await expect(host(page).locator('video')).toHaveCount(0)
  await page.clock.fastForward(5000)
  expect(media.requests).toHaveLength(3)
})

test('平台页面只在预览嵌入，退出移除且不传递编辑器登录凭据', async ({ page }) => {
  const media = await mediaRoutes(page)
  await seed(page, '/monitor/platform', { protocol: 'iframe' })
  expect(media.requests).toEqual([])
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect(host(page).frameLocator('iframe').getByText('监控平台画面')).toBeVisible()
  await expect(host(page).locator('.video-state')).toHaveText('页面已载入')
  expect(media.headers[0]!.authorization).toBeUndefined()
  expect(media.headers[0]!.referer).toBeUndefined()
  await page.getByRole('button', { name: '返回编辑', exact: true }).click()
  await expect(host(page).locator('iframe')).toHaveCount(0)
})
