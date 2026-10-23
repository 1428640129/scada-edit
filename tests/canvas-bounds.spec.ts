import { test, expect, type Page } from './fixtures'
import { blankData } from '../src/core/demo'
import { createWidget, widgetKinds } from '../src/core/widgets'
import type { StudioPen } from '../src/core/types'
import { confineCanvasRect } from '../src/core/canvas-geometry'

const key='xutu-studio.project.v1'
const shape=(id:string,x=1500,y=800,width=350,height=200):StudioPen=>({id,name:'rectangle',label:id,x,y,width,height,background:'#6292dc',lineWidth:0})
async function setup(page:Page,pens:StudioPen[]=[shape('node')]) {
  const json=JSON.stringify({schema:'xutu-studio',version:1,id:'bounds-test',name:'画布边界',activePageId:'main',pages:[{id:'main',name:'边界画布',settings:{width:1920,height:1080},data:{width:1920,height:1080,scale:1,x:0,y:0,origin:{x:0,y:0},center:{x:0,y:0},pens}}]})
  await page.addInitScript(({key,json})=>{
    localStorage.setItem('xutu-studio.inspector-layout.v2',JSON.stringify({mode:'docked'}))
    localStorage.setItem(key,json)
  },{key,json})
  await page.goto('/')
  await expect(page.getByTestId('meta2d-canvas')).toBeVisible()
  await expect.poll(()=>page.evaluate(()=>(window as any).meta2d?.store.data.pens.length)).toBe(pens.length)
}
async function within(page:Page,ids?:string[]) {
  const boxes=await page.evaluate(ids=>{
    const m=(window as any).meta2d,d=m.store.data
    return d.pens.filter((p:any)=>!ids||ids.includes(p.id)).map((p:any)=>{
      const r=p.calculative.worldRect,a=(r.rotate||0)*Math.PI/180,cx=r.x+r.width/2,cy=r.y+r.height/2
      const points=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>({x:(cx+x*r.width/2*Math.cos(a)-y*r.height/2*Math.sin(a)-d.origin.x)/d.scale,y:(cy+x*r.width/2*Math.sin(a)+y*r.height/2*Math.cos(a)-d.origin.y)/d.scale}))
      return {id:p.id,left:Math.min(...points.map(p=>p.x)),top:Math.min(...points.map(p=>p.y)),right:Math.max(...points.map(p=>p.x)),bottom:Math.max(...points.map(p=>p.y))}
    })
  },ids)
  for(const r of boxes) {
    expect(r.left,r.id+' left').toBeGreaterThanOrEqual(-.01)
    expect(r.top,r.id+' top').toBeGreaterThanOrEqual(-.01)
    expect(r.right,r.id+' right').toBeLessThanOrEqual(1920.01)
    expect(r.bottom,r.id+' bottom').toBeLessThanOrEqual(1080.01)
  }
}
async function state(page:Page) {return page.evaluate(()=>{const m=(window as any).meta2d;return m.store.data.pens.map((p:any)=>({id:p.id,rect:m.getPenRect(p),rotate:p.rotate||0}))})}
async function select(page:Page,id:string) {await page.evaluate(id=>{const m=(window as any).meta2d;m.active([m.store.pens[id]])},id)}
async function field(page:Page,name:string,value:string) {await page.getByRole('textbox',{name,exact:true}).fill(value);await page.getByRole('textbox',{name:'组件名称',exact:true}).click()}

test('旋转外接边界在极端尺寸和各个角度都不超出页面',()=>{
  for(const rotate of [-450,-90,-45,0,15,45,90,135,180,270,405]) {
    const r=confineCanvasRect({x:-150,y:1000,width:4000,height:2000,rotate},{width:1920,height:1080})
    const angle=rotate*Math.PI/180,w=Math.abs(Math.cos(angle))*r.width+Math.abs(Math.sin(angle))*r.height,h=Math.abs(Math.sin(angle))*r.width+Math.abs(Math.cos(angle))*r.height
    expect(r.x+r.width/2-w/2).toBeGreaterThanOrEqual(-1e-6)
    expect(r.y+r.height/2-h/2).toBeGreaterThanOrEqual(-1e-6)
    expect(r.x+r.width/2+w/2).toBeLessThanOrEqual(1920.000001)
    expect(r.y+r.height/2+h/2).toBeLessThanOrEqual(1080.000001)
  }
})

test('属性面板超大宽高及边缘旋转会限制到画布内，撤销重做保持有效边界',async({page})=>{
  await setup(page);await select(page,'node')
  await field(page,'旋转角度','45');await within(page)
  const before=await state(page)
  await field(page,'宽度','5000');await within(page)
  const after=await state(page)
  expect(after).not.toEqual(before)
  await page.getByRole('button',{name:'撤销',exact:true}).click()
  expect(await state(page)).toEqual(before)
  await page.getByRole('button',{name:'重做',exact:true}).click()
  expect(await state(page)).toEqual(after)
  await field(page,'高度','5000');await within(page)
  await field(page,'旋转角度','135');await within(page)
})

test('所有DOM组件、图表、表格、视频、模型和原生图形共用编辑边界',async({page})=>{
  const pens:StudioPen[]=[shape('shape'), {...shape('wire'), name:'line', type:1, anchors:[{id:'from',penId:'wire',x:0,y:0},{id:'to',penId:'wire',x:1,y:1}]}, ...widgetKinds.map(kind=>({...shape(kind),name:'studioWidget',widget:createWidget(kind,kind)}))]
  await setup(page,pens)
  for(const zoom of [.35,1.25]) {
    await page.evaluate(zoom=>(window as any).meta2d.scale(zoom),zoom)
    for(const p of pens) {
      await page.evaluate(id=>(window as any).meta2d.setValue({id,x:1800,y:1000,width:4000,height:2000,rotate:45},{history:true,doEvent:false}),p.id!)
      await within(page,[p.id!])
    }
  }
})

test('真实鼠标拖动旋转组件缩放手柄，连续放大和回缩均保持在画布内',async({page})=>{
  await setup(page,[{...shape('node',1400,700,350,200),rotate:30}]);await select(page,'node')
  const before=await state(page)
  const handle=await page.evaluate(()=>{
    const m=(window as any).meta2d,p=m.canvas.sizeCPs[2],b=m.canvas.externalElements.getBoundingClientRect(),d=m.store.data
    return {x:b.left+p.x+d.x,y:b.top+p.y+d.y,right:b.right-4,bottom:b.bottom-4}
  })
  await page.mouse.move(handle.x,handle.y);await page.mouse.down()
  await page.mouse.move(handle.x+4,handle.y+4)
  await page.mouse.move(handle.right,handle.bottom,{steps:12})
  await within(page)
  await page.mouse.move(handle.right-40,handle.bottom-30,{steps:5})
  await page.mouse.up();await within(page)
  expect(await state(page)).not.toEqual(before)
})

test('多选原生旋转整体受限且组件相对比例保持，撤销重做不会恢复越界位置',async({page})=>{
  await setup(page,[shape('a',20,20,300,160),shape('b',1700,850,180,160)])
  const before=await state(page)
  await page.evaluate(()=>{
    const m=(window as any).meta2d;m.active([m.store.pens.a,m.store.pens.b])
    const c=m.canvas.activeRect.center
    m.canvas.rotatePens({x:c.x+200,y:c.y-200})
  })
  await within(page)
  await expect.poll(()=>page.evaluate(()=>(window as any).meta2d.canvas.timer===undefined)).toBe(true)
  const after=await state(page)
  expect(after[0].rotate).toBeCloseTo(45)
  expect(after[1].rotate).toBeCloseTo(45)
  expect(after[0].rect.width/after[1].rect.width).toBeCloseTo(300/180)
  await page.getByRole('button',{name:'撤销',exact:true}).click();await within(page)
  expect(await state(page)).toEqual(before)
  await page.getByRole('button',{name:'重做',exact:true}).click();await within(page)
  expect(await state(page)).toEqual(after)
})

test('组合和嵌套子组件调整尺寸旋转时，所有子组件仍在画布内',async({page})=>{
  await setup(page,[
    {...shape('group',1300,700,500,300),name:'combine',children:['child','nested']},
    {...shape('child',.7,.7,.25,.25),parentId:'group'},
    {...shape('nested',.1,.1,.4,.4),name:'combine',parentId:'group',children:['deep']},
    {...shape('deep',.1,.1,.8,.8),parentId:'nested'},
  ])
  await select(page,'group');await field(page,'旋转角度','45');await within(page)
  await field(page,'宽度','4000');await within(page)
  await select(page,'child');await field(page,'宽度','3000');await within(page)
  await field(page,'旋转角度','135');await within(page)
})

test('运行预览中的数据事件与动画属性更新不受编辑边界约束',async({page})=>{
  await setup(page);await page.getByRole('button',{name:'预览',exact:true}).click()
  await page.evaluate(()=>(window as any).meta2d.setValue({id:'node',width:3000,rotate:45},{doEvent:false}))
  expect((await state(page))[0].rect.width).toBeCloseTo(3000)
  await page.getByRole('button',{name:'返回编辑',exact:true}).click()
  await within(page)
})
