import { test, expect, type Page, type WebSocketRoute } from './fixtures'
import { createWidget } from '../src/core/widgets'
import type { StudioPen } from '../src/core/types'
const pointId = '1988479805572857858'
const gatewayId = '1988479805572857801'
const otherId = '1988479805572857859'
const projectKey = 'xutu-studio.project.v1'

function packet(header: number, body: Buffer) {
  const length: number[] = []
  let size = body.length
  do {
    let digit = size % 128
    size = Math.floor(size / 128)
    if (size) digit |= 128
    length.push(digit)
  } while (size)
  return Buffer.concat([Buffer.from([header, ...length]), body])
}
function mqttText(value: string) {
  const text = Buffer.from(value)
  return Buffer.concat([Buffer.from([text.length >> 8, text.length & 255]), text])
}
async function broker(page: Page) {
  const sockets: WebSocketRoute[] = []
  const subscriptions: string[] = []
  const unsubscribed: string[] = []
  await page.routeWebSocket('ws://localhost:18884/mqtt', (socket) => {
    sockets.push(socket)
    let buffer = Buffer.alloc(0)
    socket.onMessage((message) => {
      buffer = Buffer.concat([buffer, Buffer.from(message)])
      while (buffer.length > 1) {
        let length = 0,
          multiplier = 1,
          index = 1
        let digit: number
        do {
          if (index >= buffer.length) return
          digit = buffer[index++]
          length += (digit & 127) * multiplier
          multiplier *= 128
        } while (digit & 128)
        if (buffer.length < index + length) return
        const type = buffer[0] >> 4,
          body = buffer.subarray(index, index + length)
        buffer = buffer.subarray(index + length)
        if (type === 1) socket.send(Buffer.from([0x20, 2, 0, 0]))
        if (type === 8 || type === 10) {
          let cursor = 2
          const grants: number[] = []
          while (cursor < body.length) {
            const size = body.readUInt16BE(cursor)
            cursor += 2
            const topic = body.subarray(cursor, cursor + size).toString()
            cursor += size
            if (type === 8) {
              subscriptions.push(topic)
              grants.push(0)
              cursor++
            } else unsubscribed.push(topic)
          }
          socket.send(
            type === 8
              ? packet(0x90, Buffer.from([body[0], body[1], ...grants]))
              : Buffer.from([0xb0, 2, body[0], body[1]]),
          )
        }
        if (type === 12) socket.send(Buffer.from([0xd0, 0]))
      }
    })
  })
  return {
    sockets,
    subscriptions,
    unsubscribed,
    publish(topic: string, value: unknown) {
      sockets
        .at(-1)!
        .send(
          packet(
            0x30,
            Buffer.concat([
              mqttText(topic),
              Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)),
            ]),
          ),
        )
    },
  }
}
async function fixture(page: Page, pens: StudioPen[] = []) {
  const writes: Record<string, unknown>[] = []
  const auth: string[] = []
  let failWrite = false
  await page.route('**/api/**', async (route) => {
    const request = route.request()
    const path = new URL(request.url()).pathname
    // Tenant discovery and captcha bootstrap are public; protected requests retain auth.
    if (!['/api/scada/getProjectAllTenant', '/api/auth/code'].includes(path)) auth.push(path + '=' + (request.headers().authorization || ''))
    let body: unknown = { code: 200, rows: [], total: 0 }
    if (path === '/api/system/user/getInfo')
      body = { code: 200, data: { user: { userName: 'tester' } } }
    else if (path === '/api/gateway/list')
      body = { code: 200, rows: [{ gatewayId, gatewayName: '冷站控制器' }], total: 1 }
    else if (path === '/api/product/list')
      body = { code: 200, rows: [{ productId: 'prod', productName: '冷机产品' }], total: 1 }
    else if (path === '/api/device/list')
      body = {
        code: 200,
        rows: [
          {
            deviceId: 'dev',
            deviceName: '冷机设备',
            thingModel:
              '{"properties":[{"pointId":1988479805572857858,"label":"供水温度","unit":"°C"}]}',
          },
        ],
        total: 1,
      }
    else if (path === '/api/pointGroup/list')
      body = { code: 200, rows: [{ pointGroupId: 'group', pointGroupName: '冷站点位' }], total: 1 }
    else if (path === '/api/point/list' || path === '/api/point/getPointByGroupIdPage') {
      return route.fulfill({
        contentType: 'application/json',
        body:
          '{"code":200,"rows":[{"id":1988479805572857858,"pointNum":"001","pointName":"供水温度","unit":"°C","gatewayId":"' +
          gatewayId +
          '"},{"id":"' +
          otherId +
          '","pointNum":"002","pointName":"冷泵开关","gatewayId":"' +
          gatewayId +
          '"}],"total":2}',
      })
    } else if (path === '/api/editor/component/getPointValuesByPointIds')
      body = { code: 200, data: {} }
    else if (path === '/api/point/writePointReturnValue') {
      writes.push(request.postDataJSON())
      body = failWrite ? { code: 500, msg: '模拟设备拒绝写入' } : { code: 200 }
    } else if (path === '/api/auth/refresh') body = { code: 200 }
    await route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) })
  })
  await page.addInitScript(
    ({ pensJson, projectKey }) => {
      const pens = JSON.parse(pensJson)
      localStorage.setItem(
        'scada-studio.connection.v1',
        JSON.stringify({
          mode: 'mqtt',
          apiBase: '/api',
          mqttUrl: 'ws://localhost:18884/mqtt',
          pointTopic: '/pointId/data',
          gatewayTopicPrefix: '/gateway/data/',
          clientId: 'legacy-client',
          reconnectPeriod: 1000,
        }),
      )
      localStorage.setItem(
        projectKey,
        JSON.stringify({
          schema: 'xutu-studio',
          version: 1,
          id: 'mqtt-test',
          name: '实时数据测试',
          activePageId: 'page1',
          pages: [
            {
              id: 'page1',
              name: '测试画布',
              data: {
                width: 1280,
                height: 720,
                scale: 1,
                x: 0,
                y: 0,
                origin: { x: 0, y: 0 },
                pens,
              },
            },
          ],
        }),
      )
    },
    { pensJson: JSON.stringify(pens), projectKey },
  )
  return {
    writes,
    auth,
    failNextWrite() {
      failWrite = true
    },
  }
}
const binding = {
  pointId,
  name: '供水温度',
  source: 'mqtt' as const,
  mode: 'value' as const,
  suffix: ' °C',
  gatewayId,
  pointNum: '001',
}
const textPen: StudioPen = {
  id: 'text1',
  name: 'text',
  label: '实时温度',
  text: '设计占位',
  x: 70,
  y: 70,
  width: 180,
  height: 70,
  binding,
}
async function selectBinding(page: Page) {
  await page.locator('.property-tabs .n-tabs-tab').filter({ hasText: '数据' }).click()
}
test('按原网关选择长 ID 点位，实时更新与设计快照、连接凭据分离', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const mock = await broker(page),
    api = await fixture(page)
  await page.goto('/?token=test-session-token')
  await page.getByRole('button', { name: '添加矩形', exact: true }).click()
  await selectBinding(page)
  await page.getByRole('button', { name: '选择点位', exact: true }).click()
  await page.getByTestId('point-picker-gateway').click()
  await page.getByText('冷站控制器', { exact: true }).click()
  await page
    .locator('.point-picker-dialog .n-data-table-tr')
    .filter({ hasText: '供水温度' })
    .click()
  await page.getByRole('button', { name: '使用点位', exact: true }).click()
  await expect(page.locator('.bound-point')).toContainText(pointId)
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect.poll(() => mock.subscriptions.includes('/pointId/data')).toBe(true)
  await expect.poll(() => mock.subscriptions.includes('/gateway/data/' + gatewayId)).toBe(true)
  mock.publish('/pointId/data', { [pointId]: 26.4 })
  await expect
    .poll(() => page.evaluate(() => (window as any).meta2d.store.data.pens[0].text))
    .toBe('26.4°C')
  mock.publish('/gateway/data/' + gatewayId, { '001': 28.1 })
  await expect
    .poll(() => page.evaluate(() => (window as any).meta2d.store.data.pens[0].text))
    .toBe('28.1°C')
  expect(api.writes).toEqual([])
  await page.getByRole('button', { name: '返回编辑', exact: true }).click()
  await page.getByRole('button', { name: '保存', exact: true }).click()
  const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), projectKey)
  expect(saved.pages[0].data.pens[0].text).not.toBe('28.1°C')
  expect(saved.pages[0].data.pens[0].binding).toMatchObject({
    pointId,
    source: 'mqtt',
    gatewayId,
    pointNum: '001',
  })
  expect(JSON.stringify(saved)).not.toContain('test-session-token')
  expect(page.url()).not.toContain('token=')
  expect(api.auth.filter((value) => !value.endsWith('=Bearer test-session-token'))).toEqual([])
  expect(errors).toEqual([])
})

test('MQTT 断线重连重新订阅，增量消息与字符串 0 不误判，关闭不再连接', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(crypto, 'randomUUID', { configurable: true, value: undefined })
  })
  const mock = await broker(page)
  await fixture(page, [{ ...textPen, binding: { ...binding, mode: 'status', suffix: '' } }])
  await page.goto('/')
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect.poll(() => mock.subscriptions.length).toBe(2)
  mock.publish('/pointId/data', { [pointId]: '0' })
  await expect
    .poll(() => page.evaluate(() => (window as any).meta2d.store.data.pens[0].text))
    .toBe('已停止')
  mock.publish('/pointId/data', 'invalid-json')
  mock.publish('/pointId/data', { unrelated: 12 })
  await expect
    .poll(() => page.evaluate(() => (window as any).meta2d.store.data.pens[0].text))
    .toBe('已停止')
  mock.sockets[0].close({ code: 1001, reason: 'test reconnect' })
  await expect.poll(() => mock.sockets.length).toBe(2)
  await expect.poll(() => mock.subscriptions.length).toBe(4)
  mock.publish('/pointId/data', { [pointId]: '1' })
  await expect
    .poll(() => page.evaluate(() => (window as any).meta2d.store.data.pens[0].text))
    .toBe('运行中')
  await page.getByRole('button', { name: '返回编辑', exact: true }).click()
  await expect.poll(() => mock.unsubscribed.includes('/gateway/data/' + gatewayId)).toBe(true)
  const status = await page.evaluate(async () => {
    const path = '/src/stores/data-source.ts'
    const { useDataSourceStore } = await import(/* @vite-ignore */ path)
    const source = useDataSourceStore()
    source.disconnect()
    return source.status
  })
  expect(status).toBe('disconnected')
  expect(mock.sockets).toHaveLength(2)
})
test('控件只在用户修改时写入，应用写入标度，异常有反馈且不修改设计值', async ({ page }) => {
  const widget = createWidget('number', '温度设定')
  widget.value = 20
  const pen: StudioPen = {
    id: 'input1',
    name: 'studioWidget',
    label: '温度设定',
    x: 80,
    y: 80,
    width: 250,
    height: 110,
    widget,
    binding: {
      ...binding,
      access: 'readwrite',
      readSign: '/',
      readFactor: 10,
      writeSign: '*',
      writeFactor: 10,
    },
  }
  const mock = await broker(page),
    api = await fixture(page, [pen])
  await page.goto('/')
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect.poll(() => mock.subscriptions.length).toBe(2)
  mock.publish('/pointId/data', { [pointId]: 250 })
  const input = page
    .locator('[data-widget-id="input1"]')
    .getByRole('textbox', { name: '温度设定', exact: true })
  await expect(input).toHaveValue('25')
  await input.focus()
  await input.blur()
  expect(api.writes).toEqual([])
  await input.fill('27')
  await input.press('Enter')
  await expect.poll(() => api.writes.length).toBe(1)
  expect(api.writes[0]).toEqual({ pointId, controlValue: 270 })
  await input.blur()
  expect(api.writes).toHaveLength(1)
  mock.publish('/pointId/data', { [pointId]: 270 })
  await expect(input).toHaveValue('27')
  api.failNextWrite()
  await input.fill('28')
  await input.press('Enter')
  await expect(page.locator('.widget-command')).toContainText('模拟设备拒绝写入')
  await page.getByRole('button', { name: '返回编辑', exact: true }).click()
  await page.getByRole('button', { name: '保存', exact: true }).click()
  const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), projectKey)
  expect(saved.pages[0].data.pens[0].widget.value).toBe(20)
  expect(api.writes).toHaveLength(2)
})
test('设备物模型与分组可选点位，目录接口失败显示明确错误', async ({ page }) => {
  await broker(page)
  await fixture(page)
  await page.goto('/')
  await page.getByRole('button', { name: '添加矩形', exact: true }).click()
  await selectBinding(page)
  await page.getByRole('button', { name: '选择点位', exact: true }).click()
  await page.getByTestId('point-picker-mode').click()
  await page.getByText('产品 / 设备', { exact: true }).click()
  await page.getByTestId('point-picker-device').click()
  await page.getByText('冷机设备', { exact: true }).click()
  await expect(
    page.locator('.point-picker-dialog .n-data-table-tr').filter({ hasText: '供水温度' }),
  ).toBeVisible()
  await page.getByTestId('point-picker-mode').click()
  await page.getByText('点位分组', { exact: true }).click()
  await page.getByTestId('point-picker-group').click()
  await page.getByText('冷站点位', { exact: true }).click()
  await expect(
    page.locator('.point-picker-dialog .n-data-table-tr').filter({ hasText: '冷泵开关' }),
  ).toBeVisible()
  await page.route('**/api/gateway/list**', (route) =>
    route.fulfill({ contentType: 'application/json', body: '{"code":500,"msg":"目录暂时不可用"}' }),
  )
  await page
    .locator('.point-picker-dialog')
    .getByRole('button', { name: '取消', exact: true })
    .click()
  await expect(page.locator('.point-picker-dialog')).not.toBeVisible()
  await page.getByRole('button', { name: '选择点位', exact: true }).click()
  await expect(page.locator('.point-picker-dialog .n-alert')).toContainText('目录暂时不可用')
})

test.beforeEach(async ({ page }) => { await page.addInitScript(() => localStorage.setItem('xutu-studio.inspector-layout.v2', JSON.stringify({ mode: 'docked' }))) })
