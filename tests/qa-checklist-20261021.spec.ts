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

test('TC-005 深浅色及属性弹窗侧栏切换后可继续编辑', async ({ page }) => {
  await setup(page, [control('number')])
  await page.getByRole('button', { name: '切换到浅色模式', exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-appearance', 'light')
  await page.getByRole('button', { name: '切换到黑夜模式', exact: true }).click()
  await expect(page.locator('html')).toHaveAttribute('data-appearance', 'dark')
  await page.evaluate(() => { const m = (window as any).meta2d; m.active([m.findOne('control')]) })
  await page.getByRole('button', { name: '属性面板显示方式', exact: true }).click()
  await page.locator('.n-dropdown-option').filter({ hasText: '弹窗' }).click()
  await expect(page.locator('.inspector-dialog-host')).toBeVisible()
  await page.getByRole('textbox', { name: '组件名称', exact: true }).fill('修改后的数字控件')
  await page.getByRole('button', { name: '关闭属性弹窗', exact: true }).click()
  await page.locator('.n-dialog').getByRole('button', { name: '确认关闭', exact: true }).click()
  await expect(page.locator('.inspector-dialog-host')).toBeHidden()
  expect(await page.evaluate(() => (window as any).meta2d.findOne('control').label)).toBe('修改后的数字控件')
})

test('TC-007 多画布重命名和顺序保存，内容独立', async ({ page }) => {
  await setup(page, [control('card')])
  await page.locator('.page-tabs').getByRole('button', { name: '新增画布', exact: true }).click()
  await page.getByRole('button', { name: '组件面板', exact: true }).click()
  await page.getByRole('button', { name: '添加矩形', exact: true }).click()
  await page.locator('.page-tabs .edit-page').last().click()
  await page.getByRole('textbox', { name: '新画布名称', exact: true }).fill('第二画布')
  await page.locator('.n-card.n-modal').getByRole('button', { name: '确定', exact: true }).click()
  const tabs = page.locator('.page-tab')
  await tabs.last().locator('.page-tab-trigger').dragTo(tabs.first().locator('.page-tab-trigger'), { targetPosition: { x: 5, y: 10 } })
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.reload()
  await expect(page.locator('.page-tab-trigger.active')).toHaveText('第二画布')
  expect(await page.evaluate(() => (window as any).meta2d.store.data.pens.length)).toBe(1)
  await page.locator('.page-tabs').getByRole('button', { name: '验收画布', exact: true }).click()
  await expect(host(page)).toHaveAttribute('data-widget-kind', 'card')
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('xutu-studio.project.v1')!).pages.map((p:any)=>p.name))).toEqual(['第二画布','验收画布'])
})

for (const action of ['set1','set0','custom'] as const) test('TC-017 TC-019 按钮动作及同值再次点击：' + action, async ({ page }) => {
  const b = await setup(page, [control('button', {}, { action, controlValue: 'AUTO' })])
  await preview(page, b.mqtt)
  const button = host(page).getByRole('button')
  await button.click(); await expect.poll(() => b.writes.length).toBe(1)
  const expected = action === 'set1' ? 1 : action === 'set0' ? 0 : 'AUTO'
  expect(b.writes[0]).toEqual({ pointId, controlValue: expected })
  await expect(button).toBeEnabled()
  await button.click(); await expect.poll(() => b.writes.length).toBe(2)
  expect(b.writes[1].controlValue).toBe(expected)
})

test('TC-018 按钮切换依据反馈，无反馈不盲目下发', async ({ page }) => {
  const b = await setup(page, [control('button', {}, { action: 'toggle' })], null)
  await preview(page, b.mqtt)
  const button = host(page).getByRole('button')
  await button.click(); await expect(host(page).getByRole('status')).toContainText('尚未收到')
  expect(b.writes).toHaveLength(0)
  b.mqtt.publish('/pointId/data', { [pointId]: 0 })
  await button.click(); await expect.poll(() => b.writes.length).toBe(1)
  expect(b.writes[0].controlValue).toBe(1)
  await expect(button).toBeEnabled()
  b.mqtt.publish('/pointId/data', { [pointId]: 1 })
  await button.click(); await expect.poll(() => b.writes.length).toBe(2)
  expect(b.writes[1].controlValue).toBe(0)
})

for (const kind of ['input','password','textarea'] as const) test('TC-021 TC-022 TC-023 TC-026 文本提交及去重：' + kind, async ({ page }) => {
  const b = await setup(page, [control(kind, { value: '设计默认值' })])
  await preview(page, b.mqtt)
  const input = host(page).locator(kind === 'textarea' ? 'textarea' : 'input').first()
  if (kind === 'password') await expect(input).toHaveAttribute('type','password')
  await input.fill(kind === 'textarea' ? '第一行' : '测试文本')
  await input.press('Enter')
  if (kind === 'textarea') { expect(b.writes).toHaveLength(0); await input.type('第二行') }
  else await expect.poll(() => b.writes.length).toBe(1)
  await input.blur(); await expect.poll(() => b.writes.length).toBe(1)
  expect(b.writes[0].controlValue).toBe(kind === 'textarea' ? '第一行\n第二行' : '测试文本')
  await page.getByRole('button', { name: '返回编辑', exact: true }).click()
  expect(await page.evaluate(() => (window as any).meta2d.findOne('control').widget.value)).toBe('设计默认值')
})

test('TC-025 TC-026 TC-027 数字标度一次、提交去重、失败后再次修改可重试', async ({ page }) => {
  const b = await setup(page, [control('number', { value: 20 }, { writeSign: '*', writeFactor: 10 })])
  await preview(page,b.mqtt)
  const input = host(page).getByRole('textbox')
  await input.fill('12.5'); await input.press('Enter'); await input.blur()
  await expect.poll(() => b.writes.length).toBe(1)
  expect(b.writes[0].controlValue).toBe(125)
  b.state.fail = true
  await input.fill('13'); await input.press('Enter')
  await expect(host(page).getByRole('status')).toContainText('测试设备拒绝写入')
  b.state.fail = false
  await input.fill('14'); await input.press('Enter')
  await expect.poll(() => b.writes.length).toBe(3)
  expect(b.writes[2].controlValue).toBe(140)
  await expect(host(page).getByRole('status')).toHaveCount(0)
  await expect(host(page)).not.toContainText('已下发')
})

for (const kind of ['select','radio','checkbox','multiselect'] as const) test('TC-028 TC-029 TC-030 TC-031 选项交互及下发边界：' + kind, async ({ page }) => {
  const b = await setup(page, [control(kind)])
  await preview(page,b.mqtt)
  if (kind === 'select' || kind === 'multiselect') {
    await host(page).locator('.n-select').click()
    await page.locator('.n-base-select-option').filter({hasText:'选项二'}).click()
  } else await host(page).getByText('选项二', {exact:true}).click()
  if (kind === 'select' || kind === 'radio') {
    await expect.poll(() => b.writes.length).toBe(1)
    expect(b.writes[0].controlValue).toBe('b')
  } else {
    await expect(host(page)).toContainText('选项二')
    expect(b.writes).toHaveLength(0)
    await page.getByRole('button',{name:'返回编辑',exact:true}).click()
    await page.getByRole('button',{name:'预览',exact:true}).click()
    if(kind==='checkbox'){await expect(host(page).getByRole('checkbox',{name:'选项二',exact:true})).not.toBeChecked();await expect(host(page).getByRole('checkbox',{name:'选项一',exact:true})).toBeChecked()}
    else {await expect(host(page)).toContainText('选项一');await expect(host(page)).not.toContainText('选项二')}
    expect(b.writes).toHaveLength(0)
  }
})

for (const condition of ['readonly','disconnected','disabled'] as const) test('TC-016 TC-036 下发限制：' + condition, async ({ page }) => {
  const b = await setup(page, [control('button', {disabled:condition==='disabled'}, {access:condition==='readonly'?'readonly':'readwrite'})])
  await preview(page,b.mqtt)
  if(condition==='disconnected') await page.evaluate(async()=>{const path='/src/stores/data-source.ts';const {useDataSourceStore}=await import(/* @vite-ignore */path);useDataSourceStore().disconnect()})
  await expect(host(page).getByRole('button')).toBeDisabled()
  expect(b.writes).toHaveLength(0)
})

test('TC-020 开关反馈不下发，手动操作只下发0和1', async ({ page }) => {
  const b=await setup(page,[control('switch')],0)
  await preview(page,b.mqtt)
  const toggle=host(page).getByRole('switch')
  await expect(toggle).not.toBeChecked()
  b.mqtt.publish('/pointId/data',{[pointId]:1});await expect(toggle).toBeChecked()
  expect(b.writes).toHaveLength(0)
  await toggle.click();await expect.poll(()=>b.writes.length).toBe(1)
  expect(b.writes[0].controlValue).toBe(0)
})

test('TC-032 滑块键盘和鼠标完成后下发', async ({ page }) => {
  const b=await setup(page,[control('slider',{value:20,min:0,max:100,step:5})],20)
  await preview(page,b.mqtt)
  const thumb=host(page).getByRole('slider')
  await thumb.focus();await thumb.press('ArrowRight')
  await expect.poll(()=>b.writes.length).toBe(1)
  expect(b.writes[0].controlValue).toBe(25)
  const rail=await host(page).locator('.n-slider-rail').boundingBox()
  await page.mouse.move(rail!.x+rail!.width*.25,rail!.y+rail!.height/2)
  await page.mouse.down();await page.mouse.move(rail!.x+rail!.width*.6,rail!.y+rail!.height/2,{steps:5});await page.mouse.up()
  await expect.poll(()=>b.writes.length).toBeGreaterThan(1)
  expect(Number(b.writes.at(-1).controlValue)%5).toBe(0)
})

test('TC-077 进度在零值、正常值和越界值下保持0到100', async ({ page }) => {
  const b=await setup(page,[control('progress')],0)
  await preview(page,b.mqtt)
  for(const value of [0,50,100,-10,150]){
    b.mqtt.publish('/pointId/data',{[pointId]:value})
    await expect(host(page).getByRole('progressbar')).toHaveAttribute('aria-valuenow',String(Math.max(0,Math.min(100,value))))
  }
  expect(b.writes).toHaveLength(0)
})

test('TC-078 TC-080 静态列表及页签内容保存重开', async ({ page }) => {
  const list=control('list',{options:[{label:'水泵',value:'pump'},{label:'冷机',value:'chiller'}]});delete list.binding
  const tabs={...control('tabs',{tabs:[{key:'one',label:'一号',content:'内容一'},{key:'two',label:'二号',content:'内容二'}]}),id:'tabs',x:1000};delete tabs.binding
  const b=await setup(page,[list,tabs])
  await preview(page,b.mqtt)
  await expect(host(page)).toContainText('水泵')
  await page.locator('[data-widget-id="tabs"]').getByText('二号',{exact:true}).click()
  await expect(page.locator('[data-widget-id="tabs"]')).toContainText('内容二')
  await page.getByRole('button',{name:'返回编辑',exact:true}).click()
  await page.getByRole('button',{name:'保存',exact:true}).click();await page.reload()
  await expect(host(page)).toContainText('冷机')
  expect(await page.evaluate(()=>(window as any).meta2d.findOne('tabs').widget.tabs)).toHaveLength(2)
})
