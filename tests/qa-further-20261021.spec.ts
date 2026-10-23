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


test('TC-024 数字范围负数小数步长及越界拦截',async({page})=>{
 const b=await setup(page,[control('number',{min:-10,max:20,step:0.5})]); await preview(page,b.mqtt);
 const input=host(page).getByRole('textbox');
 await input.fill('-2.5'); await input.press('Enter');
 await expect.poll(()=>b.writes.length).toBe(1); expect(b.writes[0].controlValue).toBe(-2.5);
 await expect(input).toBeEnabled(); await input.press('ArrowUp'); await expect(input).toHaveValue('-2'); await input.blur();
 await expect.poll(()=>b.writes.length).toBe(2); expect(b.writes[1].controlValue).toBe(-2);
 await input.fill('100'); await input.press('Enter'); await input.blur();
 await expect.poll(()=>b.writes.length).toBe(3); expect(b.writes[2].controlValue).toBe(20);
 expect(b.writes.every(w=>Number.isFinite(w.controlValue)&&w.controlValue>=-10&&w.controlValue<=20)).toBe(true);
})
test('TC-033 日期默认保存及选择另一日期产生时间戳',async({page})=>{
 const stamp=new Date(2026,9,21).getTime();
 const b=await setup(page,[control('date',{value:stamp})],stamp);
 await page.getByRole('button',{name:'保存',exact:true}).click(); await page.reload(); await preview(page,b.mqtt);
 const input=host(page).locator('input'); await expect(input).toHaveValue('2026-10-21'); await input.click();
 await page.locator('.n-date-panel-date').filter({hasText:/^22$/}).first().click();
 await expect.poll(()=>b.writes.length).toBe(1); expect(typeof b.writes[0].controlValue).toBe('number');
 expect(new Date(b.writes[0].controlValue).getDate()).toBe(22);
})
test('TC-034 时间输入产生时间戳',async({page})=>{
 const stamp=new Date(2026,9,21,9,10,11).getTime(); const b=await setup(page,[control('time',{value:stamp})],stamp);
 await preview(page,b.mqtt); const input=host(page).locator('input'); await expect(input).toHaveValue('09:10:11');
 await input.fill('12:34:56'); await input.press('Enter'); await input.blur();
 await expect.poll(()=>b.writes.length).toBe(1); const t=new Date(b.writes[0].controlValue);
 expect([t.getHours(),t.getMinutes(),t.getSeconds()]).toEqual([12,34,56]);
})
test('TC-035 颜色选择完成发送颜色字符串',async({page})=>{
 const b=await setup(page,[control('color',{value:'#336699'})],'#336699'); await preview(page,b.mqtt);
 await host(page).locator('.n-color-picker').click(); const panel=page.locator('.n-color-picker-panel');
 await expect(panel).toBeVisible(); await panel.locator('input').first().fill('#FF0000');
 await panel.locator('input').first().press('Enter');
 await panel.locator('input').first().blur();
 await expect.poll(()=>b.writes.length).toBe(1); expect(String(b.writes[0].controlValue).toLowerCase()).toMatch(/ff0000|255,\s*0,\s*0/);
})
for(const kind of ['input','select','switch','slider'] as const) test('TC-036 禁用与重新启用：'+kind,async({page})=>{
 const b=await setup(page,[control(kind,{disabled:true})]); await preview(page,b.mqtt);
 const disabled=kind==='input'?host(page).getByRole('textbox'):kind==='switch'?host(page).getByRole('switch'):kind==='slider'?host(page).locator('.n-slider'):host(page).locator('.n-base-selection');
 if(kind==='input') await expect(disabled).toBeDisabled();
 else await expect(disabled).toHaveClass(/disabled/);
 if(kind==='switch'){await disabled.click();await expect(disabled).not.toBeChecked()}
 expect(b.writes).toHaveLength(0);
 await page.evaluate(()=>{const m=(window as any).meta2d,p=m.findOne('control');m.setValue({id:p.id,widget:{...p.widget,disabled:false}},{doEvent:false});m.render()});
 if(kind==='input') await expect(disabled).toBeEnabled(); else await expect(disabled).not.toHaveClass(/disabled/);
})
