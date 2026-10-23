import { test, expect, type Page } from './fixtures'
import { broker } from './table-mqtt-fixture'
import { createWidget, type WidgetKind } from '../src/core/widgets'
import type { StudioPen, PointBinding } from '../src/core/types'

const pointId = '1988479805572857858', gatewayId = '1988479805572857801'
const binding: PointBinding = { pointId, gatewayId, pointNum: '001', name: '测试点', mode: 'value', suffix: '', source: 'mqtt', access: 'readwrite' }
function control(kind: WidgetKind, patch: Record<string, unknown> = {}, bind: Partial<PointBinding> = {}): StudioPen {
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


test('TC-081 基础图形和工艺符号逐一添加修改及保存',async({page})=>{
 await setup(page,[]);const names=['矩形','圆形','菱形','文本','水泵','阀门','储罐'];
 for(const name of names){await page.getByRole('textbox',{name:'搜索资源',exact:true}).fill(name);await page.getByRole('button',{name:'添加'+name,exact:true}).click();await expect(page.getByRole('textbox',{name:'组件名称',exact:true})).toHaveValue(name);await page.getByRole('textbox',{name:'组件名称',exact:true}).fill(name+'验收');await page.getByRole('textbox',{name:'宽度',exact:true}).click()}
 await page.getByRole('button',{name:'保存',exact:true}).click();await page.reload();await expect.poll(()=>page.evaluate(()=>!!(window as any).meta2d)).toBe(true);
 expect(await page.evaluate(()=>(window as any).meta2d.store.data.pens.map((p:any)=>p.label))).toEqual(names.map(n=>n+'验收'));
 await page.screenshot({path:test.info().outputPath('symbols.png')});
})
test('TC-093 TC-095 模型三视角保存恢复、网格及自动旋转',async({page})=>{
 const p=control('model3d',{model:{kind:'tower',view:'perspective',showGrid:false,autoRotate:false}});delete p.binding;await setup(page,[p]);const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 const viewer=page.locator('.model-viewer'),canvas=viewer.locator('canvas');
 for(const [label,view] of [['正面','front'],['俯视','top'],['透视','perspective']]){
  await expect(viewer).toHaveAttribute('data-ready','true');await page.evaluate(()=>{const m=(window as any).meta2d;m.active([m.findOne('control')])});
  await page.locator('.widget-properties .n-select').nth(2).click();await page.getByText(label!,{exact:true}).last().click();
  await page.getByRole('button',{name:'保存',exact:true}).click();await page.reload();await expect.poll(()=>page.evaluate(()=>!!(window as any).meta2d)).toBe(true);await expect(viewer).toHaveAttribute('data-ready','true');
  expect(await page.evaluate(()=>(window as any).meta2d.findOne('control').widget.model.view)).toBe(view);
 }
 await page.evaluate(()=>{const m=(window as any).meta2d;m.active([m.findOne('control')])});
 const before=await canvas.screenshot();await page.getByRole('switch',{name:'模型地面网格',exact:true}).click();await expect.poll(async()=>(await canvas.screenshot()).equals(before)).toBe(false);
 await page.getByRole('switch',{name:'自动旋转模型',exact:true}).click();await page.getByRole('button',{name:'预览',exact:true}).click();const initial=await canvas.screenshot();await expect.poll(async()=>(await canvas.screenshot()).equals(initial)).toBe(false);
 await page.getByRole('button',{name:'返回编辑',exact:true}).click();await page.waitForTimeout(250);const stopped=await canvas.screenshot();await page.waitForTimeout(250);expect((await canvas.screenshot()).equals(stopped)).toBe(true);expect(errors).toEqual([]);
 await canvas.screenshot({path:test.info().outputPath('tower-grid.png')});
})
