import { test, expect, type Page } from './fixtures'
import { createWidget, parseWidget, type WidgetConfig } from '../src/core/widgets'
import { createChartSource, emptyChartSeries, chartRange, parseChartSource, type ChartSourceMode } from '../src/core/chart-source'
import { axisChartData, statusChartData } from '../src/core/chart-api'
import { legacyChartWidget } from '../src/core/legacy-chart'
const p1 = '1988479805572857858', p2 = '1988479805572857859', g1 = '1988479805572857801'
const binding = (name: string, pointId = '') => ({ ...emptyChartSeries(), name, pointId, gatewayId: g1 })
function config(mode: ChartSourceMode, kind: WidgetConfig['chartKind'] = 'multi-line') {
  return parseWidget({ ...createWidget('chart', '业务图表', kind), chartSource: {
    ...createChartSource(mode), refreshSeconds: 1, series: [binding('温度', p1), binding('压力', p2)],
  } })
}
async function seed(page: Page, widgets: WidgetConfig[]) {
  await page.addInitScript(widgets => {
    if (!localStorage.getItem('charts-seeded')) {
      localStorage.setItem('charts-seeded', '1')
      localStorage.setItem('xutu-studio.project.v1', JSON.stringify({ schema: 'xutu-studio', version: 1,
        id: 'charts', name: '图表测试', activePageId: 'main', pages: [{ id: 'main', name: '图表画布', data: {
          width: 1280, height: 720, scale: 1, x: 0, y: 0, origin: { x: 0, y: 0 },
          pens: widgets.map((widget, i) => ({ id: 'chart' + i, name: 'studioWidget', label: widget.title,
            x: 30 + i * 600, y: 40, width: 560, height: 360, widget })),
        } }] }))
    }
    localStorage.setItem('xutu-studio.inspector-layout.v2', JSON.stringify({ mode: 'docked' }))
  }, widgets)
  await page.goto('/')
  await expect(page.locator('[data-widget-kind="chart"]')).toHaveCount(widgets.length)
}
async function select(page: Page) {
  await page.waitForFunction(() => !!(window as any).meta2d?.store.data.pens.length)
  await page.evaluate(() => { const m = (window as any).meta2d; m.active([m.store.data.pens[0]]) })
  const tab = page.locator('.property-tabs .n-tabs-tab').filter({ hasText: '数据' })
  await tab.click()
  await expect(tab).toHaveClass(/n-tabs-tab--active/)
  const panel = page.locator('.chart-source-panel')
  await expect(panel).toBeVisible()
  return panel
}
async function option(page: Page, control: string, label: string) {
  await page.getByLabel(control, { exact: true }).click()
  await page.locator('.n-base-select-option').filter({ hasText: label }).click()
}
async function chartOption(page: Page, index = 0) {
  return page.locator('[data-testid="chart-renderer"]').nth(index).evaluate(async el => {
    const importer = new Function('p', 'return import(p)')
    const { getInstanceByDom } = await importer('/node_modules/.vite/deps/echarts_core.js')
    return getInstanceByDom(el)?.getOption()
  })
}

test('图表适配器保留多系列顺序、重复点位和空数据；趋势按时间对齐', () => {
  const a = binding('A', p1), b = binding('空'), c = binding('同点', p1)
  expect(axisChartData({ xaxis: ['1', '2'], yaxis: [{ name: 'x', dataList: [2, null] }, { dataList: ['', '4'] }] }, [a, b, c]))
    .toEqual({ categories: ['1', '2'], series: [ { name: 'A', values: [2, null] }, { name: '空', values: [null, null] }, { name: '同点', values: [null, 4] } ] })
  expect(axisChartData({ xaxis: ['a', 'b'], yaxis: [3, 4] }, [a]).series[0]!.values).toEqual([3, 4])
  expect(statusChartData([{ binding: a, data: { points: [{ time: '2026-10-19 02:00:00', value: 1 }] } },
    { binding: c, data: { points: [{ time: '2026-10-19 01:00:00', value: 0 }] } }]).series)
    .toEqual([{ name: 'A', values: [null, 1] }, { name: '同点', values: [0, null] }])
  expect(() => parseChartSource({ ...createChartSource(), refreshSeconds: 0 })).toThrow()
  expect(() => chartRange({ ...createChartSource('status'), rangeMode: 'fixed' })).toThrow()
})

test('旧折线、柱状、状态趋势、能耗图和能耗表可转换并保存重开', () => {
  for (const tag of ['chart-line-vue-new', 'chart-bar-vue-new', 'chart-trend-vue', 'chart-energy-vue', 'chart-energy-table-vue']) {
    const widget = legacyChartWidget({ tag, title: '旧业务图表', props: {
      timing: { val: 5000 }, timeDimension: { val: 'month' }, trendStartTime: { val: '2026-10-18 00:00:00' },
      trendEndTime: { val: '2026-10-19 00:00:00' }, seriesData: { val: { xaxis: ['t'], yaxis: [{ dataList: [null] }] } },
    }, binds: [{ bind_name: '温度', bind_point_id: p1, bind_gateway_id: g1 },
      { bind_name: '用量', bind_point_id: p1 + ',' + p2, bind_gateway_id: g1 }] })!
    expect(parseWidget(JSON.parse(JSON.stringify(widget)))).toEqual(widget)
    expect(widget.chartSource!.refreshSeconds).toBe(5)
    expect(widget.chartData.series[0]!.values).toEqual([null])
    if (tag.includes('energy')) expect(widget.chartSource!.series[1]!.pointIds).toEqual([p1, p2])
    if (tag.includes('trend')) expect(widget.chartSource).toMatchObject({ rangeMode: 'fixed', source: 'status' })
  }
})

test('多系列折线按后台接口查询、自动刷新，退出停止且不覆盖设计数据', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message))
  const calls: string[] = []
  await page.route('**/editor/component/lineChart?**', route => {
    calls.push(new URL(route.request().url()).searchParams.get('pointIdList')!)
    expect(route.request().headers().authorization).toBe('Bearer test-session-token')
    return route.fulfill({ json: { code: 200, data: { xaxis: ['后台时刻A', '后台时刻B'],
      yaxis: [{ name: 'API-A', dataList: [null, 19] }, { name: 'API-B', dataList: [2, 4] }] } } })
  })
  await seed(page, [config('line')]); expect(calls).toHaveLength(0)
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect.poll(() => calls.length).toBeGreaterThanOrEqual(2)
  expect(calls.every(s => s === p1 + ',' + p2)).toBe(true)
  await expect(page.locator('[data-testid="chart-renderer"]')).toContainText('后台时刻A')
  const rendered = await chartOption(page)
  expect(rendered.series.map((s: any) => s.name)).toEqual(['温度', '压力'])
  expect(rendered.series[0].data).toEqual([null, 19])
  await page.getByRole('button', { name: '返回编辑', exact: true }).click()
  const count = calls.length
  await page.waitForTimeout(1200)
  expect(calls).toHaveLength(count)
  await page.getByRole('button', { name: '保存', exact: true }).click()
  const saved = JSON.parse(await page.evaluate(() => localStorage.getItem('xutu-studio.project.v1') || '{}'))
  expect(JSON.stringify(saved)).not.toContain('后台时刻A')
  expect(errors).toEqual([])
})

test('柱状图多系列与失败重试，晚到结果不会重新启动查询', async ({ page }) => {
  let calls = 0, release: (() => void) | undefined
  await page.route('**/editor/component/barChart?**', async route => {
    calls++
    if (calls === 1) return route.fulfill({ json: { code: 500, msg: '统计暂不可用' } })
    if (calls === 3) await new Promise<void>(r => { release = r })
    return route.fulfill({ json: { code: 200, data: { xaxis: ['产量'], yaxis: [
      { name: '1', dataList: [10] }, { name: '2', dataList: [20] },
    ] } } })
  })
  await seed(page, [config('bar', 'grouped-bar')])
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect(page.locator('.chart-backend-error')).toContainText('统计暂不可用')
  await page.locator('.chart-backend-error').getByRole('button', { name: '重试' }).click()
  await expect(page.locator('[data-testid="chart-renderer"]')).toContainText('产量')
  expect((await chartOption(page)).series.map((s: any) => s.type)).toEqual(['bar', 'bar'])
  await expect.poll(() => calls).toBe(3)
  await page.getByRole('button', { name: '返回编辑', exact: true }).click()
  release!()
  await page.waitForTimeout(1300)
  expect(calls).toBe(3)
  await expect(page.locator('[data-testid="chart-renderer"]')).not.toContainText('产量')
})

test('在线趋势分别查询整个网关和点位，保留固定时间与空样本，最近时间默认24小时', async ({ page }) => {
  const calls: URL[] = []
  await page.route('**/captureAlarm/statusTrend?**', route => {
    const url = new URL(route.request().url()); calls.push(url)
    return route.fulfill({ json: { code: 200, data: { targetName: '在线状态', points: [
      { time: url.searchParams.has('pointId') ? '2026-10-19 02:00:00' : '2026-10-19 01:00:00', value: 1 },
    ] } } })
  })
  const widget = config('status', 'status-trend')
  Object.assign(widget.chartSource!, { rangeMode: 'fixed', startTime: '2026-10-19 00:00:00', endTime: '2026-10-19 03:00:00' })
  widget.chartSource!.series[0]!.pointId = ''
  await seed(page, [widget])
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect.poll(() => calls.length).toBeGreaterThanOrEqual(2)
  expect(calls[0]!.searchParams.has('pointId')).toBe(false)
  expect(calls[1]!.searchParams.get('pointId')).toBe(p2)
  expect(calls[0]!.searchParams.get('startTime')).toBe('2026-10-19 00:00:00')
  await expect.poll(async () => (await chartOption(page))?.series[0]?.data).toEqual([1, null])
  const rendered = await chartOption(page)
  expect(rendered.series[1].data).toEqual([null, 1]); expect(rendered.dataZoom).toHaveLength(2)
  expect(rendered.series[0].step).toBe('end')
  const range = chartRange(createChartSource('status'), new Date(2026, 9, 19, 12))
  expect(range).toEqual({ startTime: '2026-10-18 12:00:00', endTime: '2026-10-19 12:00:00' })
})

test('能耗图和能耗表按系列提交多点位/分组，日月年时间维度正确且无设备写入', async ({ page }) => {
  const bodies: any[] = []; const writes: string[] = []
  await page.route('**/point/getPointByGroupIdPage?**', route => route.fulfill({ contentType: 'application/json',
    body: `{"code":200,"rows":[{"id":${p1}},{"id":${p2}}],"total":2}` }))
  await page.route('**/editor/component/energyStatistics', route => {
    bodies.push(route.request().postDataJSON())
    return route.fulfill({ json: { code: 200, data: { timeList: ['2026-10-01', '2026-10-02'], dataMap: [
      { name: '一组', dataList: [123.5, null] }, { name: '二组', dataList: [0, 26] },
    ] } } })
  })
  await page.route('**/writePointReturnValue', route => { writes.push(route.request().url()); return route.fulfill({ json: { code: 200 } }) })
  const a = config('energy', 'energy'), b = config('energy', 'energy-table')
  for (const w of [a, b]) {
    w.chartSource!.series[0]!.pointIds = [p1, p2]
    Object.assign(w.chartSource!.series[1]!, { bindingType: 'group', groupId: '9876543210123456789', pointIds: [] })
  }
  a.chartSource!.timeDimension = 'month'; b.chartSource!.timeDimension = 'year'
  await seed(page, [a, b])
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect(page.getByTestId('energy-table')).toContainText('123.5')
  await expect(page.getByTestId('energy-table')).toContainText('—')
  await expect(page.getByTestId('energy-table')).toContainText('时间维度：年')
  expect(bodies.some(b => b.timeFlag === 'month')).toBe(true)
  expect(bodies.some(b => b.timeFlag === 'year')).toBe(true)
  expect(bodies[0].pointList).toEqual([[p1, p2], [p1, p2]])
  expect((await chartOption(page)).series).toHaveLength(2)
  expect(writes).toEqual([])
  await page.screenshot({ path: test.info().outputPath('energy-preview-dark.png') })
  await page.evaluate(() => document.documentElement.setAttribute('data-appearance', 'light'))
  await expect(page.getByTestId('energy-table')).toContainText('123.5')
  await page.screenshot({ path: test.info().outputPath('energy-preview-light.png') })
})

test('数据面板可配置系列、选择统计点位和分组，保存后恢复能耗表', async ({ page }) => {
  await page.route('**/pointStatisticsConfig/list?**', route => route.fulfill({ contentType: 'application/json',
    body: `{"code":200,"rows":[{"pointId":${p1},"pointName":"一号电表"},{"pointId":${p2},"pointName":"二号电表"}],"total":2}` }))
  await page.route('**/pointGroup/list?**', route => route.fulfill({ json: { code: 200, rows: [{ id: '99', name: '办公区' }], total: 1 } }))
  const widget = config('energy', 'energy-table'); widget.chartSource!.series = [emptyChartSeries()]
  await seed(page, [widget]); const panel = await select(page)
  await panel.getByRole('textbox', { name: '图表系列名称 1', exact: true }).fill('总用电')
  await option(page, '能耗统计点位 1', '一号电表')
  await page.keyboard.press('Escape')
  await option(page, '能耗统计点位 1', '二号电表')
  await page.keyboard.press('Escape')
  await panel.getByRole('button', { name: '新增系列', exact: true }).click()
  await option(page, '能耗绑定方式 2', '点位分组')
  await option(page, '能耗分组 2', '办公区')
  await option(page, '能耗时间维度', '日')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.reload(); await select(page)
  await expect(page.getByRole('textbox', { name: '图表系列名称 1', exact: true })).toHaveValue('总用电')
  const settings = await page.evaluate(() => (window as any).meta2d.store.data.pens[0].widget.chartSource)
  expect(settings.series[0].pointIds).toEqual([p1, p2]); expect(settings.series[1].groupId).toBe('99')
  expect(settings.timeDimension).toBe('date')
  await page.getByRole('textbox', { name: '图表系列名称 1', exact: true }).click()
  await page.screenshot({ path: test.info().outputPath('energy-chart-settings.png'), animations: 'disabled' })
})

test('折线配置可新增系列，独立选择点位，保存重开后仍按顺序保留', async ({ page }) => {
  await page.route('**/gateway/list?**', route => route.fulfill({ json: { code: 200, rows: [{ id: g1, gatewayName: '一号控制器' }], total: 1 } }))
  for (const path of ['product/list', 'pointGroup/list']) await page.route('**/' + path + '?**', route => route.fulfill({ json: { code: 200, rows: [], total: 0 } }))
  await page.route('**/point/list?**', route => route.fulfill({ contentType: 'application/json', body:
    `{"code":200,"rows":[{"id":${p1},"pointName":"供水温度","pointNum":"1"},{"id":${p2},"pointName":"回水温度","pointNum":"2"}],"total":2}` }))
  await page.route('**/getPointValuesByPointIds', route => route.fulfill({ json: { code: 200, data: {} } }))
  const w = config('static'); w.chartSource!.series = []
  await seed(page, [w]); const panel = await select(page)
  await option(page, '图表数据源', '后台折线图')
  for (let i = 0; i < 2; i++) {
    if (i) await panel.getByRole('button', { name: '新增系列', exact: true }).click()
    await panel.getByRole('button', { name: '选择系列点位 ' + (i + 1), exact: true }).click()
    const dialog = page.locator('.point-picker-dialog')
    await page.getByTestId('point-picker-gateway').click()
    await page.locator('.n-base-select-option').filter({ hasText: '一号控制器' }).click()
    await dialog.locator('.n-data-table-tr').filter({ hasText: i ? '回水温度' : '供水温度' }).click()
    await dialog.getByRole('button', { name: '使用点位', exact: true }).click()
  }
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.reload(); await select(page)
  const settings = await page.evaluate(() => (window as any).meta2d.store.data.pens[0].widget.chartSource)
  expect(settings.series.map((s: any) => s.pointId)).toEqual([p1, p2])
  expect(settings.series.map((s: any) => s.name)).toEqual(['供水温度', '回水温度'])
  await page.getByRole('textbox', { name: '图表系列名称 1', exact: true }).click()
  await page.screenshot({ path: test.info().outputPath('line-series-settings.png'), animations: 'disabled' })
})
