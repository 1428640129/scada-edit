import { test, expect } from './fixtures'
import { broker } from './table-mqtt-fixture'
import { createWidget, parseWidget } from '../src/core/widgets'
import { createEventRule } from '../src/core/behaviors'

for (const kind of ['switch', 'multi', 'analog'] as const) {
  test(`单元格${kind}下发不会触发表格隐藏，普通单元格点击仍执行组件事件`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', e => errors.push(e.message))
    const mqtt = await broker(page)
    const writes: any[] = []
    let fail = false
    let releaseWrite: () => void = () => {}
    const firstWrite = new Promise<void>(resolve => { releaseWrite = resolve })
    await page.route('**/api/**', async route => {
      const path = new URL(route.request().url()).pathname
      if (path.endsWith('/getPointValuesByPointIds')) return route.fulfill({json:{code:200,data:{'test-point':0}}})
      if (path.endsWith('/writePointReturnValue')) {
        writes.push(route.request().postDataJSON())
        if (writes.length === 1) await firstWrite
        return route.fulfill({json:fail ? {code:500,msg:'测试拒绝下发'} : {code:200}})
      }
      return route.fallback()
    })
    const widget = parseWidget({...createWidget('table','下发表格'), tablePagination:false,
      columns:[{key:'point',title:'状态'}, {key:'note',title:'说明'}],
      rows:[{point:'test-point',note:'普通单元格'}],
      tableCells:[{row:0,key:'point',binding:{source:'mqtt',pointId:'test-point',access:'readonly',mode:'value',suffix:''},
        clickOutput:{dispatchType:kind,action:'toggle',options:kind==='multi' ? [{value:'0',label:'关闭'},{value:'1',label:'开启'}] : []}}]})
    await page.addInitScript(({widget,event}) => {
      localStorage.setItem('xutu-studio.project.v1',JSON.stringify({schema:'xutu-studio',version:1,id:'test',name:'测试',activePageId:'p',pages:[{id:'p',name:'测试',data:{width:1280,height:720,scale:1,x:0,y:0,origin:{x:0,y:0},pens:[{id:'table1',name:'studioWidget',x:20,y:20,width:850,height:380,widget,studioEvents:[event]}]}}]}))
      localStorage.setItem('scada-studio.connection.v1',JSON.stringify({mode:'mqtt',apiBase:'/api',clientId:'table-visibility-test',mqttUrl:'ws://localhost:18884/mqtt',pointTopic:'/pointId/data',gatewayTopicPrefix:'/gateway/data/',reconnectPeriod:1000}))
    },{widget,event:createEventRule('hide')})
    await page.goto('/')
    const table = page.locator('[data-widget-kind="table"]')
    await expect(table).toBeVisible()
    await page.getByRole('button',{name:'预览',exact:true}).click()
    await expect.poll(()=>mqtt.subscriptions.includes('/pointId/data')).toBe(true)
    const operate = async (next='1') => {
      if (kind==='switch') await table.getByRole('button',{name:'切换第1行状态',exact:true}).click()
      else if (kind==='multi') {
        await table.locator('.n-select').click()
        await page.getByText(next==='1'?'开启':'关闭',{exact:true}).click()
      } else {
        const input=table.getByRole('textbox',{name:'下发第1行状态',exact:true})
        await input.click()
        await input.fill(next)
        await input.press('Enter')
        await input.blur()
      }
    }
    await operate()
    await expect.poll(()=>writes.length).toBe(1)
    await expect(table).toBeVisible()
    releaseWrite()
    await expect.poll(()=>page.evaluate(()=>(window as any).meta2d.store.pens.table1.visible)).not.toBe(false)
    mqtt.publish('/pointId/data',{'test-point':1})
    await expect.poll(()=>page.evaluate(()=>(window as any).meta2d.store.pens.table1.visible)).not.toBe(false)
    await expect(table).toBeVisible()
    fail=true
    await operate('0')
    await expect.poll(()=>writes.length).toBe(2)
    await expect(table.getByRole('status')).toContainText('测试拒绝下发')
    await expect(table).toBeVisible()
    if (kind==='switch') await page.screenshot({path:test.info().outputPath('table-still-visible.png')})
    await table.getByText('普通单元格',{exact:true}).click()
    await expect(table).toBeHidden()
    await page.getByRole('button',{name:'返回编辑',exact:true}).click()
    await expect(table).toBeVisible()
    expect(errors).toEqual([])
  })
}
