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


for (const group of [{id:'9876543210123456789',groupName:'后台分组'}, {groupId:'9876543210123456789',groupName:'后台分组'}, {pointGroupId:'9876543210123456789',pointGroupName:'后台分组'}]) {
  test('能耗分组兼容后台字段 '+Object.keys(group)[0], async ({page}) => {
    await page.route('**/pointGroup/list?**',route=>route.fulfill({json:{code:200,rows:[group],total:1}}))
    const queried: string[]=[]
    await page.route('**/point/getPointByGroupIdPage?**',route=>{
      queried.push(new URL(route.request().url()).searchParams.get('pointGroupId')!)
      return route.fulfill({json:{code:200,rows:[{pointId:p1}],total:1}})
    })
    await page.route('**/editor/component/energyStatistics',route=>route.fulfill({json:{code:200,data:{timeList:['今天'],dataMap:[{dataList:[15]}]}}}))
    const w=config('energy','energy-table')
    w.chartSource!.series=[{...emptyChartSeries(),bindingType:'group'}]
    await seed(page,[w]); await select(page)
    await option(page,'能耗分组 1','后台分组')
    await expect(page.getByLabel('能耗分组 1',{exact:true})).toContainText('后台分组')
    await page.getByRole('button',{name:'保存',exact:true}).click()
    await page.reload(); await select(page)
    await option(page,'能耗分组 1','后台分组')
    const actual=await page.evaluate(()=>(window as any).meta2d.store.data.pens[0].widget.chartSource.series[0].groupId)
    expect(actual).toBe('9876543210123456789')
    await page.getByRole('button',{name:'预览',exact:true}).click()
    await expect.poll(()=>queried.length).toBeGreaterThan(0)
    expect(queried.every(id=>id==='9876543210123456789')).toBe(true)
    await expect(page.locator('[data-widget-kind="chart"]')).toContainText('15')
  })
}

test('分组读取失败后重试分组接口，不误请求统计点位', async ({page}) => {
  let groups=0, points=0
  await page.route('**/pointGroup/list?**',route=>{
    groups++
    return route.fulfill({json:groups===1 ? {code:500,msg:'分组读取失败'} : {code:200,rows:[{id:'99',groupName:'重试分组'}],total:1}})
  })
  await page.route('**/pointStatisticsConfig/list?**',route=>{points++; return route.fulfill({json:{code:200,rows:[],total:0}})})
  const w=config('energy','energy-table')
  w.chartSource!.series=[{...emptyChartSeries(),bindingType:'group'}]
  await seed(page,[w]); const panel=await select(page)
  await page.getByLabel('能耗分组 1',{exact:true}).click()
  await expect(panel).toContainText('分组读取失败')
  await page.keyboard.press('Escape')
  await panel.getByRole('button',{name:'重试',exact:true}).click()
  await option(page,'能耗分组 1','重试分组')
  expect(groups).toBe(2)
  expect(points).toBe(0)
  await expect(page.getByLabel('能耗分组 1',{exact:true})).toContainText('重试分组')
})
