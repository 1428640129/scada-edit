import { test, expect, type Page } from './fixtures'
import { broker } from './table-mqtt-fixture'
import { createWidget, type WidgetConfig, type WidgetKind } from '../src/core/widgets'
import type { StudioPen, PointBinding } from '../src/core/types'

const pointId = '1988479805572857858', gatewayId = '1988479805572857801'
const binding: PointBinding = { pointId, gatewayId, pointNum: '001', name: '测试点', mode: 'value', suffix: '', source: 'mqtt', access: 'readwrite' }
function control(kind: WidgetKind, patch: Partial<WidgetConfig> = {}, bind: Partial<PointBinding> = {}): StudioPen {
  return { id: 'control', name: 'studioWidget', label: '测试控件', x: 150, y: 150, width: 650, height: 240,
    widget: { ...createWidget(kind, '测试控件'), ...patch }, binding: { ...binding, ...bind } }
}
async function setup(page: Page, pens: StudioPen[], reading: unknown = 0) {
  const mqtt = await broker(page), writes: any[] = [], state = { fail: false }
  await page.route('**/api/editor/component/getPointValuesByPointIds', route => route.fulfill({ json: { code: 200, data: { [pointId]: reading } } }))
  await page.route('**/api/point/writePointReturnValue', route => {
    writes.push(route.request().postDataJSON())
    return route.fulfill({ json: state.fail ? { code: 500, msg: '测试设备拒绝写入' } : { code: 200 } })
  })
  await page.addInitScript((serializedPens: string) => {
    const pens = JSON.parse(serializedPens)
    localStorage.setItem('xutu-studio.inspector-layout.v2', JSON.stringify({ mode: 'docked' }))
    localStorage.setItem('scada-studio.connection.v1', JSON.stringify({ mode: 'mqtt', apiBase: '/api', mqttUrl: 'ws://localhost:18884/mqtt', pointTopic: '/pointId/data', gatewayTopicPrefix: '/gateway/data/', clientId: 'qa-client', reconnectPeriod: 1000 }))
    if (!localStorage.getItem('xutu-studio.project.v1')) localStorage.setItem('xutu-studio.project.v1', JSON.stringify({ schema: 'xutu-studio', version: 1, id: 'qa-checklist', name: '隔离验收画布', activePageId: 'main', pages: [{ id: 'main', name: '验收画布', data: { width: 1920, height: 1080, scale: 1, x: 0, y: 0, origin: { x: 0, y: 0 }, pens } }] }))
  }, JSON.stringify(pens))
  await page.goto('/')
  await expect(page.locator('.studio-shell')).toBeVisible()
  return { mqtt, writes, state }
}
async function preview(page: Page, mqtt: Awaited<ReturnType<typeof broker>>) {
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect.poll(() => mqtt.subscriptions.includes('/pointId/data')).toBe(true)
}
const host = (page: Page) => page.locator('[data-widget-id="control"]')


async function dataPanel(page:Page){await page.evaluate(()=>{const m=(window as any).meta2d;m.active([m.findOne('control')])});await page.locator('.property-tabs .n-tabs-tab').filter({hasText:'数据'}).click()}
test('TC-040 导入接口报错和错误响应保持原表格',async({page})=>{
 const p=control('table');delete p.binding;await setup(page,[p]);await dataPanel(page);
 const before=await page.evaluate(()=>JSON.stringify((window as any).meta2d.findOne('control').widget));
 let malformed=false;await page.route('**/editor/component/importTable',r=>r.fulfill({json:malformed?{code:200,data:{bad:'malformed'}}:{code:500,msg:'测试导入格式错误'}}));
 const file=page.locator('.inspector .table-properties:not(.is-embedded) input[type=file]');
 await file.setInputFiles({name:'bad.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:Buffer.from('invalid xlsx')});
 await expect(page.getByRole('alert')).toContainText('测试导入格式错误');expect(await page.evaluate(()=>JSON.stringify((window as any).meta2d.findOne('control').widget))).toBe(before);
 malformed=true;await file.setInputFiles({name:'bad.xlsx',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',buffer:Buffer.from('invalid response')});
 await expect(page.getByRole('alert')).toBeVisible();expect(await page.evaluate(()=>JSON.stringify((window as any).meta2d.findOne('control').widget))).toBe(before);
})
test('TC-041 表格新增删除行列、改表头、保存重开',async({page})=>{
 const p=control('table',{columns:[{key:'a',title:'原列'}],rows:[{a:'第一行'},{a:'第二行'}]});delete p.binding;await setup(page,[p]);await dataPanel(page);
 await page.getByRole('button',{name:'配置表格行列与单元格',exact:true}).last().click();const dialog=page.locator('.table-settings-dialog');
 await dialog.getByRole('button',{name:'增加行',exact:true}).click();await dialog.getByRole('button',{name:'增加列',exact:true}).click();
 await expect(dialog.locator('tbody tr')).toHaveCount(3);await dialog.getByRole('button',{name:'列2',exact:true}).click();const column=page.locator('.table-column-dialog');
 await column.locator('input').first().fill('新列');await column.getByRole('button',{name:'保存列配置',exact:true}).click();await expect(dialog.getByRole('button',{name:'新列',exact:true})).toBeVisible();
 await dialog.getByRole('button',{name:'删除行',exact:true}).first().click();await expect(dialog.locator('tbody tr')).toHaveCount(2);
 await expect(dialog.getByRole('button',{name:'配置第1行原列',exact:true})).toContainText('第二行');
 await dialog.getByRole('button',{name:'新列',exact:true}).click();await column.getByRole('button',{name:'删除列',exact:true}).click();await expect(dialog.getByRole('button',{name:'新列',exact:true})).toHaveCount(0);
 await dialog.getByRole('button',{name:'完成',exact:true}).click();await page.locator('.n-dialog').getByRole('button',{name:'确认关闭',exact:true}).click();
 await page.getByRole('button',{name:'保存',exact:true}).click();await page.reload();await expect.poll(()=>page.evaluate(()=>!!(window as any).meta2d)).toBe(true);
 expect(await page.evaluate(()=>{const w=(window as any).meta2d.findOne('control').widget;return {columns:w.columns.map((c:any)=>c.title),rows:w.rows}})).toEqual({columns:['原列'],rows:[{a:'第二行'},{a:''}]});
})
for(const kind of ['list','tabs'] as const)test('TC-078 TC-080 数据编辑增删改及保存：'+kind,async({page})=>{
 const p=control(kind);delete p.binding;await setup(page,[p]);await dataPanel(page);const input=page.getByRole('textbox',{name:'组件数据 JSON',exact:true});
 const first=kind==='list'?{value:'a',options:[{label:'首项',value:'a'},{label:'移除项',value:'b'},{label:'末项',value:'c'}]}:[{key:'a',label:'首签',content:'内容A'},{key:'b',label:'移除签',content:'内容B'},{key:'c',label:'末签',content:'内容C'}];
 await input.fill(JSON.stringify(first));await page.getByRole('button',{name:'应用数据',exact:true}).click();await expect(page.getByText('应用成功',{exact:true}).last()).toBeVisible();
 const second=kind==='list'?{value:'c',options:[{label:'修改末项',value:'c'},{label:'首项',value:'a'}]}:[{key:'c',label:'修改末签',content:'修改内容C'},{key:'a',label:'首签',content:'内容A'}];
 await input.fill(JSON.stringify(second));await page.getByRole('button',{name:'应用数据',exact:true}).click();await page.getByRole('button',{name:'保存',exact:true}).click();await page.reload();await expect.poll(()=>page.evaluate(()=>!!(window as any).meta2d)).toBe(true);await page.getByRole('button',{name:'预览',exact:true}).click();
 if(kind==='list'){await expect(host(page)).toContainText('修改末项');await expect(host(page)).not.toContainText('移除项');const text=await host(page).textContent();expect(text!.indexOf('修改末项')).toBeLessThan(text!.indexOf('首项'))}
 else {await expect(host(page)).toContainText('修改内容C');await host(page).getByText('首签',{exact:true}).click();await expect(host(page)).toContainText('内容A');await expect(host(page)).not.toContainText('移除签')}
})
for(const kind of ['graph','sankey'] as const)test('TC-057 图表非法节点和循环在界面拒绝应用：'+kind,async({page})=>{
 const config=createWidget('chart','关系测试',kind);const p=control('chart',config);delete p.binding;await setup(page,[p]);await dataPanel(page);await page.locator('.table-advanced-data > summary').click();
 const input=page.getByRole('textbox',{name:'组件数据 JSON',exact:true});const bad={...config.chartData,nodes:[{name:'A'},{name:'B'}],links:kind==='graph'?[{source:'A',target:'missing',value:1}]:[{source:'A',target:'B',value:1},{source:'B',target:'A',value:1}]};
 await input.fill(JSON.stringify(bad));await page.getByRole('button',{name:'应用数据',exact:true}).click();await expect(page.getByRole('alert')).toContainText(kind==='graph'?'已有节点':'循环');
 await input.fill(JSON.stringify({...bad,links:[{source:'A',target:'B',value:1}]}));await page.getByRole('button',{name:'应用数据',exact:true}).click();await expect(page.getByRole('alert')).toHaveCount(0);await expect(page.locator('[data-testid="chart-renderer"] svg')).toBeVisible();
})
