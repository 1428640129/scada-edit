import { test, expect, type Page } from './fixtures'
import { readFile } from 'node:fs/promises'
import { broker } from './table-mqtt-fixture'
import { createWidget, parseWidget, type WidgetConfig } from '../src/core/widgets'
import { importTableData, tableBinding, tableDisplay } from '../src/core/table'
import { legacyTableWidget } from '../src/core/legacy-table'

const p1 = '1988479805572857858',
  p2 = '1988479805572857859',
  p3 = '1988479805572857860',
  p4 = '1988479805572857861'
const png =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg=='
const table = (page: Page) => page.locator('[data-widget-kind="table"]')

test('导入保留映射，空点位不复用旧绑定，旧表格配置可以转换并保存', () => {
  const legacy = legacyTableWidget({
    tag: 'sys-table-vue',
    title: '旧表格',
    props: {
      tableRows: {
        val: [
          {
            prop: 'status',
            label: '状态',
            cellType: 'image',
            imageMappings: [{ value: '0', ossId: '9007199254740993123', imageUrl: png }],
            clickOutput: { dispatchType: 'click', options: [{ label: '开机', commandValue: '1' }] },
          },
        ],
      },
      tableData: { val: [{ status: p1 }, { status: '' }] },
      enablePagination: { val: false },
    },
    binds: [
      {
        bind_attr: 'props.tableData.val[0].status',
        bind_point_id: p1,
        bind_gateway_id: 'gateway',
        cellType: 'text',
        imageMappings: [{ value: '0', label: '关闭' }],
      },
    ],
  })!
  expect(legacy.tablePagination).toBe(false)
  expect(legacy.columns[0]!.clickOutput).toMatchObject({
    dispatchType: 'multi',
    options: [{ label: '开机', value: '1' }],
  })
  expect(tableBinding(legacy, 0, 'status')).toMatchObject({
    pointId: p1,
    source: 'mqtt',
    gatewayId: 'gateway',
  })
  expect(tableBinding(legacy, 1, 'status')).toBeUndefined()
  const imported = parseWidget({
    ...legacy,
    ...importTableData(legacy, {
      code: 200,
      data: {
        header: [{ prop: 'status', label: '新状态' }],
        data: [{ status: p2 }, { status: '静态文字' }],
      },
    }),
  })
  expect(imported.columns[0]!.imageMappings![0]!.ossId).toBe('9007199254740993123')
  expect(imported.tableCells![0]!.imageMappings![0]!.label).toBe('关闭')
  expect(tableBinding(imported, 0, 'status')!.pointId).toBe(p2)
  expect(tableBinding(imported, 0, 'status')!.gatewayId).toBeUndefined()
  expect(importTableData(imported, { header: [], data: [{ status: p1 }] }).columns?.[0]?.key).toBe(
    'status',
  )
  expect(
    tableDisplay(0, {
      cellType: 'text',
      imageMappings: [
        { value: '', label: '空行' },
        { value: '0', label: '停机' },
      ],
    }),
  ).toEqual({ text: '停机' })
  const empty = parseWidget({ ...imported, ...importTableData(imported, [{ status: '' }]) })
  expect(tableBinding(empty, 0, 'status')).toBeUndefined()
  expect(parseWidget(JSON.parse(JSON.stringify(imported)))).toEqual(imported)
  expect(
    tableDisplay(false, { cellType: 'text', imageMappings: [{ value: '0', label: '停机' }] }),
  ).toEqual({ text: '停机' })
  expect(
    tableDisplay(0, { cellType: 'image', imageMappings: [{ value: '0', imageUrl: png }] }),
  ).toEqual({ image: png })
  expect(
    tableDisplay(125, {
      computeSign: '/',
      scalingFactor: 10,
      decimalPlaces: 2,
      displayFormat: '*℃',
    }),
  ).toEqual({ text: '12.50℃' })
  expect(() => parseWidget({ ...legacy, tableCells: [{ row: 99, key: 'status' }] })).toThrow()
})

test('新表格提供模板与 Excel 上传、列映射、单格图片和静态文字配置，并可保存重开', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  let uploadHeaders: Record<string, string> = {},
    uploadBody = ''
  await page.route('**/editor/component/getImportTableTemplate', (route) =>
    route.fulfill({
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      body: Buffer.from('template'),
    }),
  )
  await page.route('**/editor/component/importTable', (route) => {
    uploadHeaders = route.request().headers()
    uploadBody = route.request().postData() || ''
    return route.fulfill({
      contentType: 'application/json',
      body: `{"code":200,"data":{"header":[{"prop":"name","label":"名称"},{"prop":"state","label":"状态"}],"data":[{"name":"设备A","state":${p1}},{"name":"设备B","state":${p2}}]}}`,
    })
  })
  await page.goto('/')
  await page.locator('.page-tabs').getByRole('button', { name: '空白画布', exact: true }).click()
  await page.getByRole('textbox', { name: '搜索资源' }).fill('表格')
  await page.getByRole('button', { name: '添加表格', exact: true }).click()
  const center = await page.evaluate(() => {
    const m = (window as any).meta2d,
      pen = m.store.active[0],
      rect = pen.calculative.worldRect,
      bounds = m.canvas.externalElements.getBoundingClientRect()
    return {
      x: bounds.left + (m.store.data.x || 0) + rect.x + rect.width / 2,
      y: bounds.top + (m.store.data.y || 0) + rect.y + rect.height / 2,
    }
  })
  await page.mouse.dblclick(center.x, center.y)
  const downloaded = page.waitForEvent('download')
  await page.getByRole('button', { name: '下载表格模板', exact: true }).click()
  expect((await downloaded).suggestedFilename()).toBe('表格导入模板.xlsx')
  await page.locator('.table-properties input[type=file]').setInputFiles({
    name: 'points.xlsx',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer: Buffer.from('xlsx fixture'),
  })
  await expect(page.getByRole('status').filter({ hasText: '已导入 2 行点位数据' })).toBeVisible()
  expect(uploadHeaders['content-type']).toMatch(/^multipart\/form-data; boundary=/)
  expect(uploadHeaders.authorization).toBe('Bearer test-session-token')
  expect(uploadBody).toContain('name="file"; filename="points.xlsx"')
  await expect(table(page)).toContainText(p1)
  await page.getByRole('button', { name: '配置表格行列与单元格', exact: true }).click()
  await page
    .locator('.table-settings-dialog')
    .getByRole('button', { name: '状态', exact: true })
    .click()
  const column = page.locator('.table-column-dialog')
  await column.getByRole('button', { name: '增加映射', exact: true }).click()
  await column.getByRole('textbox', { name: '映射原始值 1', exact: true }).fill('0')
  await column.getByRole('textbox', { name: '映射文字 1', exact: true }).fill('关闭')
  await column.getByRole('button', { name: '保存列配置', exact: true }).click()
  await page.getByRole('button', { name: '配置第1行状态', exact: true }).click()
  const cell = page.locator('.table-cell-dialog')
  await expect(cell.getByRole('textbox', { name: '单元格点位 ID', exact: true })).toHaveValue(p1)
  await cell
    .getByTestId('table-display-type')
    .getByRole('button', { name: '图片', exact: true })
    .click()
  await cell
    .getByTestId('table-display-type')
    .getByRole('button', { name: '跟随整列', exact: true })
    .click()
  await expect(cell.getByText('当前跟随整列：回显文字。', { exact: false })).toBeVisible()
  await cell
    .getByTestId('table-display-type')
    .getByRole('button', { name: '图片', exact: true })
    .click()
  await cell.getByRole('textbox', { name: '映射原始值 1', exact: true }).fill('0')
  await cell.getByText('使用图片地址', { exact: true }).click()
  await cell.getByRole('textbox', { name: '映射图片地址 1', exact: true }).fill(png)
  await cell.getByRole('button', { name: '保存单元格配置', exact: true }).click()
  await page.getByRole('button', { name: '配置第1行名称', exact: true }).click()
  await cell.locator('.color-field').filter({ hasText: '静态文字' }).getByRole('switch').click()
  await cell.getByRole('textbox', { name: '单元格内容', exact: true }).fill('冷却泵A')
  await cell.getByRole('button', { name: '保存单元格配置', exact: true }).click()
  await expect(page.getByRole('button', { name: '配置第1行名称', exact: true })).toContainText(
    '冷却泵A',
  )
  await page
    .locator('.table-settings-dialog')
    .getByRole('button', { name: '完成', exact: true })
    .click()
  await page.locator('.n-dialog').getByRole('button', { name: '确认关闭', exact: true }).click()
  await page.getByRole('button', { name: '关闭属性弹窗', exact: true }).click()
  await page.locator('.n-dialog').getByRole('button', { name: '确认关闭', exact: true }).click()
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.reload()
  await expect(table(page)).toContainText('冷却泵A')
  const exported = await page.evaluate(() => JSON.parse(localStorage.getItem('xutu-studio.project.v1')!))
  const widget = exported.pages
    .flatMap((p: any) => p.data.pens)
    .find((p: any) => p.widget?.kind === 'table').widget
  expect(widget.rows[0].state).toBe(p1)
  expect(widget.tableCells.find((c: any) => c.key === 'state')).toMatchObject({
    row: 0,
    cellType: 'image',
    binding: { pointId: p1 },
    imageMappings: [{ value: '0', imageUrl: png }],
  })
  expect(widget.tableCells.find((c: any) => c.key === 'name')).toMatchObject({ static: true })
  expect(widget.columns[1].imageMappings[0].label).toBe('关闭')
  expect(errors).toEqual([])
})

test('数据面板直接选择图片或文字回显，映射可编辑、预览并保存，JSON 默认收起', async ({
  page,
}, testInfo) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await broker(page)
  await seed(
    page,
    parseWidget({
      ...createWidget('table', '设备运行表'),
      columns: [
        { key: 'status', title: '运行图片' },
        { key: 'description', title: '状态文字' },
      ],
      rows: [{ status: 0, description: 1 }],
    }),
  )
  await page.addInitScript(() =>
    localStorage.setItem('xutu-studio.inspector-layout.v2', JSON.stringify({ mode: 'docked' })),
  )
  await page.goto('/')
  await expect(table(page)).toBeVisible()
  await page.evaluate(() => {
    const m = (window as any).meta2d
    m.active([m.store.data.pens[0]])
  })
  await page.locator('.property-tabs .n-tabs-tab').filter({ hasText: '数据' }).click()
  const panel = page.locator('.inspector .table-properties:not(.is-embedded)')
  await expect(panel.getByText('回显方式', { exact: true })).toBeVisible()
  await expect(page.locator('.table-advanced-data')).not.toHaveAttribute('open')
  await page.locator('.table-advanced-data > summary').click()
  await expect(page.getByRole('textbox', { name: '组件数据 JSON', exact: true })).toBeVisible()
  await page.locator('.table-advanced-data > summary').click()
  const status = panel.locator('[data-column-key="status"]')
  await status.getByRole('button', { name: '图片', exact: true }).click()
  await expect(status.getByRole('button', { name: '图片', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await status.getByRole('button', { name: '增加映射', exact: true }).click()
  await status.getByRole('textbox', { name: '映射原始值 1', exact: true }).fill('0')
  const imageData = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 16
    canvas.height = 16
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#22a77c'
    ctx.fillRect(0, 0, 16, 16)
    return canvas.toDataURL('image/png')
  })
  await status
    .locator('input[type=file]')
    .setInputFiles({
      name: 'running.png',
      mimeType: 'image/png',
      buffer: Buffer.from(imageData.split(',')[1]!, 'base64'),
    })
  await expect(status.getByRole('img', { name: '映射图片 1', exact: true })).toBeVisible()
  const description = panel.locator('[data-column-key="description"]')
  await description.getByRole('button', { name: '配置状态文字映射', exact: true }).click()
  await description.getByRole('button', { name: '增加映射', exact: true }).click()
  await description.getByRole('textbox', { name: '映射原始值 1', exact: true }).fill('1')
  await description.getByRole('textbox', { name: '映射文字 1', exact: true }).fill('运行')
  await description.getByRole('button', { name: '配置状态文字映射', exact: true }).click()
  await status.getByRole('button', { name: '配置运行图片映射', exact: true }).click()
  const light = page.getByRole('button', { name: '切换到浅色模式', exact: true })
  if (await light.isVisible()) await light.click()
  await expect(page.locator('html')).toHaveAttribute('data-appearance', 'light')
  await page.locator('.property-tabs > .n-tabs-pane-wrapper').evaluate((el) => (el.scrollTop = 0))
  await page
    .locator('.inspector')
    .screenshot({ path: testInfo.outputPath('table-panel-light.png'), animations: 'disabled' })
  expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  await page.getByRole('button', { name: '切换到黑夜模式', exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-appearance', 'dark')
  await page
    .locator('.inspector')
    .screenshot({ path: testInfo.outputPath('table-panel-dark.png'), animations: 'disabled' })
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.reload()
  await expect(table(page)).toBeVisible()
  const columns = await page.evaluate(
    () => (window as any).meta2d.store.data.pens[0].widget.columns,
  )
  expect(columns[0]).toMatchObject({
    cellType: 'image',
    imageMappings: [{ value: '0', imageUrl: imageData }],
  })
  expect(columns[1]).toMatchObject({ imageMappings: [{ value: '1', label: '运行' }] })
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect(table(page).getByRole('img', { name: '运行图片', exact: true })).toBeVisible()
  await expect(table(page)).toContainText('运行')
  expect(errors).toEqual([])
})

async function seed(page: Page, widget: WidgetConfig) {
  await page.addInitScript((widget) => {
    if (!localStorage.getItem('table-fixture-initialized')) {
      localStorage.setItem('table-fixture-initialized', '1')
      localStorage.setItem(
        'xutu-studio.project.v1',
        JSON.stringify({
          schema: 'xutu-studio',
          version: 1,
          id: 'table-test',
          name: '表格测试',
          activePageId: 'page1',
          pages: [
            {
              id: 'page1',
              name: '表格画布',
              data: {
                width: 1280,
                height: 720,
                scale: 1,
                x: 0,
                y: 0,
                origin: { x: 0, y: 0 },
                pens: [
                  {
                    id: 'table1',
                    name: 'studioWidget',
                    label: '点位表格',
                    x: 20,
                    y: 20,
                    width: 850,
                    height: 380,
                    widget,
                  },
                ],
              },
            },
          ],
        }),
      )
    }
    localStorage.setItem(
      'scada-studio.connection.v1',
      JSON.stringify({
        mode: 'mqtt',
        apiBase: '/api',
        clientId: 'legacy-client',
        mqttUrl: 'ws://localhost:18884/mqtt',
        pointTopic: '/pointId/data',
        gatewayTopicPrefix: '/gateway/data/',
        reconnectPeriod: 1000,
      }),
    )
  }, widget)
}

test('表格当前页实时图片文字回显，用户操作才下发且模拟量只缩放一次', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const mqtt = await broker(page),
    writes: Record<string, unknown>[] = [],
    reads: string[][] = []
  let fail = false
  await page.route('**/api/**', (route) => {
    const pathname = new URL(route.request().url()).pathname
    if (pathname.endsWith('/getPointValuesByPointIds')) {
      reads.push(route.request().postDataJSON().pointIdList)
      return route.fulfill({
        json: { code: 200, data: { [p1]: 0, [p2]: 25, [p3]: 2, [p4]: false, second: 1 } },
      })
    }
    if (pathname.endsWith('/writePointReturnValue')) {
      writes.push(route.request().postDataJSON())
      return route.fulfill({ json: fail ? { code: 500, msg: '设备拒绝写入' } : { code: 200 } })
    }
    return route.fallback()
  })
  const widget = parseWidget({
    ...createWidget('table', '点位表格'),
    pageSize: 1,
    tablePointMode: true,
    columns: [
      {
        key: 'state',
        title: '开关',
        cellType: 'image',
        imageMappings: [{ value: '0', imageUrl: png }],
        clickOutput: { dispatchType: 'switch', action: 'toggle' },
      },
      {
        key: 'temperature',
        title: '温度',
        clickOutput: { dispatchType: 'analog', computeSign: '*', scalingFactor: 10 },
      },
      {
        key: 'mode',
        title: '模式',
        clickOutput: {
          dispatchType: 'multi',
          options: [
            { value: '2', label: '自动' },
            { value: '1', label: '手动' },
          ],
        },
      },
      {
        key: 'text',
        title: '文字',
        cellType: 'text',
        imageMappings: [
          { value: '0', label: '停机' },
          { value: '1', label: '运行' },
        ],
      },
    ],
    rows: [
      { state: p1, temperature: p2, mode: p3, text: p4 },
      { state: 'second', temperature: '', mode: '', text: '' },
    ],
  })
  await seed(page, widget)
  await page.goto('/')
  await expect(table(page)).toContainText(p1)
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect.poll(() => mqtt.subscriptions.includes('/pointId/data')).toBe(true)
  await expect(table(page).getByRole('img', { name: '开关', exact: true })).toHaveAttribute(
    'src',
    png,
  )
  await expect(table(page)).toContainText('停机')
  await expect(
    table(page).getByRole('textbox', { name: '下发第1行温度', exact: true }),
  ).toHaveValue('25')
  expect(reads.flat()).not.toContain('second')
  expect(writes).toHaveLength(0)
  await table(page).getByRole('button', { name: '切换第1行开关', exact: true }).click()
  await expect.poll(() => writes.length).toBe(1)
  expect(writes[0]).toMatchObject({ pointId: p1, controlValue: 1 })
  mqtt.publish('/pointId/data', { [p1]: 1, [p4]: true })
  await expect(table(page)).toContainText('运行')
  await expect(table(page).getByRole('img', { name: '开关', exact: true })).toHaveCount(0)
  expect(writes).toHaveLength(1)
  const input = table(page).getByRole('textbox', { name: '下发第1行温度', exact: true })
  await input.fill('12.5')
  await input.press('Enter')
  await input.blur()
  await expect.poll(() => writes.length).toBe(2)
  expect(writes[1]).toMatchObject({ pointId: p2, controlValue: 125 })
  await table(page).locator('.n-select').click()
  await page.getByText('手动', { exact: true }).click()
  await expect.poll(() => writes.length).toBe(3)
  expect(writes[2]).toMatchObject({ pointId: p3, controlValue: '1' })
  fail = true
  await table(page).getByRole('button', { name: '切换第1行开关', exact: true }).click()
  await expect(table(page).getByRole('status')).toContainText('设备拒绝写入')
  await table(page).locator('.n-pagination-item--button').last().click()
  await expect.poll(() => reads.flat().includes('second')).toBe(true)
  await expect(
    table(page).getByRole('button', { name: '切换第2行开关', exact: true }),
  ).toBeVisible()
  await page.getByRole('button', { name: '返回编辑', exact: true }).click()
  await expect(table(page)).toContainText(p1)
  expect(writes).toHaveLength(4)
  const saved = await page.evaluate(() => (window as any).meta2d.store.data.pens[0].widget.rows)
  expect(saved).toEqual(widget.rows)
  expect(errors).toEqual([])
})
