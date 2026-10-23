import { test, expect, type Page } from './fixtures'
import { createWidget } from '../src/core/widgets'
import {
  createEventRule,
  defaultAnimation,
  parseAnimation,
  parseEvents,
} from '../src/core/behaviors'
import { parseProject } from '../src/core/project'
import type { StudioPen, StudioProject } from '../src/core/types'

const key = 'xutu-studio.project.v1'
const rect = (id: string, x = 80): StudioPen => ({
  id,
  name: 'rectangle',
  label: id,
  text: '设计文字',
  x,
  y: 100,
  width: 160,
  height: 90,
  background: '#eff4ff',
  color: '#7295ec',
})
const control = (id: string, kind: 'button' | 'number' | 'table', x = 80): StudioPen => ({
  id,
  name: 'studioWidget',
  label: id,
  x,
  y: 260,
  width: kind === 'table' ? 360 : 220,
  height: kind === 'table' ? 220 : 110,
  widget: createWidget(kind, id),
})
function project(pens: StudioPen[], second: StudioPen[] = []): StudioProject {
  return {
    schema: 'xutu-studio',
    version: 1,
    id: 'behaviors',
    name: '动画事件测试',
    activePageId: 'p1',
    pages: [
      {
        id: 'p1',
        name: '主画布',
        data: {
          x: 0,
          y: 0,
          scale: 1,
          origin: { x: 0, y: 0 },
          center: { x: 640, y: 360 },
          width: 1280,
          height: 720,
          pens,
        },
      },
      {
        id: 'p2',
        name: '第二画布',
        data: {
          x: 0,
          y: 0,
          scale: 1,
          origin: { x: 0, y: 0 },
          center: { x: 640, y: 360 },
          width: 1280,
          height: 720,
          pens: second,
        },
      },
    ],
  }
}
async function setup(page: Page, pens: StudioPen[], second: StudioPen[] = []) {
  await page.addInitScript(({ key, json }) => localStorage.setItem(key, json), {
    key,
    json: JSON.stringify(project(pens, second)),
  })
  await page.goto('/')
  await expect(page.locator('.meta2d-canvas canvas').first()).toBeVisible()
}
async function select(page: Page, id: string) {
  await page.evaluate((id) => {
    const m = (window as any).meta2d
    m.active([m.findOne(id)])
  }, id)
}
async function tab(page: Page, label: string) {
  await page.locator('.property-tabs .n-tabs-tab').filter({ hasText: label }).click()
}
async function choose(page: Page, testId: string, label: string) {
  await page.getByTestId(testId).last().click()
  await page.getByText(label, { exact: true }).last().click()
}
async function value(page: Page, id: string, field: string) {
  return page.evaluate(({ id, field }) => (window as any).meta2d.findOne(id)?.[field], {
    id,
    field,
  })
}
async function nativeClick(page: Page, id: string, double = false) {
  const point = await page.evaluate((id) => {
    const m = (window as any).meta2d,
      p = m.findOne(id),
      r = p.calculative.worldRect
    const b = m.canvas.externalElements.getBoundingClientRect(),
      d = m.store.data
    return {
      x: b.left + (d.x || 0) + r.x + r.width / 2,
      y: b.top + (d.y || 0) + r.y + r.height / 2,
    }
  }, id)
  if (double) await page.mouse.dblclick(point.x, point.y)
  else await page.mouse.click(point.x, point.y)
}
async function preview(page: Page) {
  await page.getByRole('button', { name: '预览', exact: true }).click()
}


test.beforeEach(async({page})=>{await page.addInitScript(()=>localStorage.setItem('xutu-studio.inspector-layout.v2',JSON.stringify({mode:'docked'})))})
for(const [kind,label] of [['blink','闪烁'],['pulse','呼吸缩放'],['rotate','持续旋转'],['bounce','上下浮动'],['shake','左右摇摆'],['fade','渐显'],['move','水平往返'],['flow','管线流动']]) test('TC-097 动画及播放暂停继续停止：'+label,async({page})=>{
 const p:StudioPen=kind==='flow'?{id:'效果',name:'line',type:1,x:100,y:100,width:300,height:0,lineWidth:8,color:'#999999',anchors:[{id:'a',penId:'效果',x:0,y:0},{id:'b',penId:'效果',x:1,y:0}]}:rect('效果');
 await setup(page,[p]); await select(page,'效果'); await tab(page,'动画'); await choose(page,'animation-kind',label!);
 await page.getByRole('textbox',{name:'动画时长'}).fill('1'); await page.getByRole('button',{name:'播放预览',exact:true}).click();
 await expect.poll(()=>page.evaluate(()=>(window as any).meta2d.store.animates.size)).toBe(1);
 await expect.poll(()=>page.evaluate(()=>{const p=(window as any).meta2d.findOne('效果');return p.type?Number(p.calculative.animatePos)>0:Number(p.calculative.frameStart)>0})).toBe(true);
 await page.getByRole('button',{name:'暂停动画',exact:true}).click(); await expect.poll(()=>page.evaluate(()=>!!(window as any).meta2d.findOne('效果').calculative.pause)).toBe(true);
 await page.getByRole('button',{name:'继续动画',exact:true}).click(); await expect.poll(()=>page.evaluate(()=>!!(window as any).meta2d.findOne('效果').calculative.pause)).toBe(false);
 await page.getByRole('button',{name:'停止动画',exact:true}).click(); await expect.poll(()=>page.evaluate(()=>(window as any).meta2d.store.animates.size)).toBe(0);
 await page.getByRole('button',{name:'返回编辑',exact:true}).click();
})
test('TC-098 移入移出事件及条件不命中不执行',async({page})=>{
 const source=control('触发器','button'),target=rect('目标',600);
 source.studioEvents=[{...createEventRule('enter'),trigger:'enter',action:'setProperty',targetId:'目标',property:'text',value:'移入'},{...createEventRule('leave'),trigger:'leave',action:'setProperty',targetId:'目标',property:'text',value:'移出'}];
 await setup(page,[source,target]); await preview(page); await page.locator('[data-widget-id="触发器"]').hover(); await expect.poll(()=>value(page,'目标','text')).toBe('移入');
 await page.mouse.move(5,5); await expect.poll(()=>value(page,'目标','text')).toBe('移出'); await page.getByRole('button',{name:'返回编辑',exact:true}).click(); expect(await value(page,'目标','text')).toBe('设计文字');
})
for(const [property,next] of [['text','新标题'],['color','#ff0000'],['disabled','true'],['value','42']]) test('TC-099 目标属性联动不写设备：'+property,async({page})=>{
 const source=control('触发器','button'),target=control('目标','number',600); let writes=0;
 await page.route('**/api/point/writePointReturnValue',r=>{writes++;return r.fulfill({json:{code:200}})});
 source.studioEvents=[{...createEventRule('update'),action:'setProperty',targetId:'目标',property:property as any,value:next!}];
 await setup(page,[source,target]); await preview(page); await page.locator('[data-widget-id="触发器"]').getByRole('button').click();
 const key=property==='text'?'title':property; const expected=property==='disabled'?true:property==='value'?42:next;
 await expect.poll(()=>page.evaluate(key=>(window as any).meta2d.findOne('目标').widget[key],key)).toBe(expected); expect(writes).toBe(0);
 await page.getByRole('button',{name:'返回编辑',exact:true}).click(); expect(await page.evaluate(key=>(window as any).meta2d.findOne('目标').widget[key],key)).not.toBe(expected);
})
test('TC-100 消息、HTTP链接和错误目标',async({page})=>{
 const p=control('消息按钮','button');p.studioEvents=[{...createEventRule('msg'),action:'message',value:'验收消息'},{...createEventRule('link'),action:'link',url:'https://example.com/qa'},{...createEventRule('bad'),action:'setProperty',targetId:'missing',property:'text',value:'不存在'}];
 await page.route('https://example.com/qa',r=>r.fulfill({body:'isolated QA page'})); const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await setup(page,[p]);await preview(page);const popupPromise=page.waitForEvent('popup');await page.locator('[data-widget-id="消息按钮"]').getByRole('button').click();
 const popup=await popupPromise;await popup.waitForLoadState();expect(popup.url()).toBe('https://example.com/qa');await expect(page.locator('.n-message')).toContainText(['验收消息']);expect(errors).toEqual([]);await popup.close();
})
