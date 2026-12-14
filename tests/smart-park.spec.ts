import { test, expect } from './fixtures'
import { createSmartParkPage } from '../src/core/smart-park-page'
import { createModelSettings, parseModelSettings } from '../src/core/model-catalog'
import type { StudioPen } from '../src/core/types'

test('智慧公园项目保持1920×1080和独立模型配置，旧模型默认不显示面板',()=>{
  const p=createSmartParkPage(),pen=p.data.pens![0] as StudioPen
  expect([p.data.width,p.data.height,pen.width,pen.height]).toEqual([1920,1080,1920,1080])
  expect(pen.widget?.model?.kind).toBe('smart-park')
  expect(parseModelSettings(JSON.parse(JSON.stringify(pen.widget!.model!)))).toEqual(pen.widget!.model)
  expect(createModelSettings('smart-park').smartParkDashboard).toBe(false)
  expect(createModelSettings('park').smartParkDashboard).toBeUndefined()
  expect(JSON.stringify(p).length).toBeLessThan(12000)
})

test('智慧公园喷灌逐个控制、灯光、筛选、镜头定位及保存重开',async({page})=>{
  test.setTimeout(90000)
  const errors:string[]=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error'&&/WebGL|shader|VALIDATE/.test(m.text()))errors.push(m.text())})
  await page.goto('/')
  await page.getByRole('button',{name:'场景面板',exact:true}).click()
  await page.getByRole('button',{name:'写实三维',exact:true}).click()
  await expect(page.locator('[data-scene-type="realistic"]')).toHaveCount(10)
  await page.getByRole('textbox',{name:'搜索场景',exact:true}).fill('喷灌')
  await expect(page.locator('[data-scene-type="smart-park"]')).toHaveCount(1)
  await page.getByRole('button',{name:'使用三维场景 智慧公园',exact:true}).click()
  const viewer=page.locator('.model-viewer[data-model-kind="smart-park"]'),canvas=viewer.locator('canvas')
  // Locator screenshots include DOM above the canvas. Hide the HUD clock and focus rings
  // while comparing the rendered park, so only actual 3D motion affects the result.
  const capture=()=>canvas.screenshot({style:'.smart-park-overlay{visibility:hidden!important}'})
  await expect(viewer).toHaveAttribute('data-ready','true')
  await expect(page.getByTestId('smart-park-dashboard')).toBeVisible()
  await page.getByRole('button',{name:'预览',exact:true}).click()
  await expect(viewer).toHaveAttribute('data-smart-park-water','true')
  await page.getByRole('button',{name:'停止中央草坪喷灌',exact:true}).click()
  await expect(page.locator('.park-list-caption')).toContainText('3 组运行')
  await page.getByRole('button',{name:'关闭全部公园喷灌',exact:true}).click()
  await expect(viewer).toHaveAttribute('data-smart-park-water','false')
  await expect(page.locator('.park-list-caption')).toContainText('0 组运行')
  const stopped=await capture();await page.waitForTimeout(180)
  expect((await capture()).equals(stopped)).toBe(true)
  await page.getByRole('button',{name:'开启公园照明',exact:true}).click()
  await expect(viewer).toHaveAttribute('data-smart-park-lights','true')
  expect((await capture()).equals(stopped)).toBe(false)
  await page.getByRole('button',{name:'关闭公园照明',exact:true}).click()
  await page.getByRole('button',{name:'启动中央草坪喷灌',exact:true}).click()
  await expect(page.locator('.park-list-caption')).toContainText('1 组运行')
  const running=await capture();await page.waitForTimeout(180)
  expect((await capture()).equals(running)).toBe(false)
  await page.getByRole('button',{name:'关闭全部公园喷灌',exact:true}).click()
  await page.getByRole('button',{name:'筛选灯控设备',exact:true}).click()
  await expect(page.getByRole('button',{name:'筛选灯控设备',exact:true})).toHaveAttribute('aria-pressed','true')
  await expect(page.getByRole('button',{name:'场景点位中央草坪喷灌',exact:true})).toHaveCount(0)
  await page.getByRole('button',{name:'筛选喷灌设备',exact:true}).click()
  const pin=page.getByRole('button',{name:'场景点位中央草坪喷灌',exact:true}),before=await pin.getAttribute('style'),box=(await canvas.boundingBox())!
  const start=await page.evaluate(box=>{
    for(const [u,v]of[[.57,.49],[.48,.42],[.6,.7]]){const x=box.x+box.width*u!,y=box.y+box.height*v!;if(document.elementFromPoint(x,y)?.tagName==='CANVAS')return{x,y}}
    throw new Error('没有可拖动的三维画布区域')
  },box)
  await page.mouse.move(start.x,start.y)
  await page.mouse.down();await page.mouse.move(start.x+box.width*.08,start.y+box.height*.03,{steps:8});await page.mouse.up()
  await expect.poll(()=>pin.getAttribute('style')).not.toBe(before)
  await page.getByRole('button',{name:'全区态势',exact:true}).click()
  await expect(pin).toHaveAttribute('style',before!)
  await page.getByRole('button',{name:'返回编辑',exact:true}).click()
  await page.getByRole('button',{name:'保存',exact:true}).click()
  await page.reload();await expect(viewer).toHaveAttribute('data-ready','true')
  await expect(page.getByTestId('smart-park-dashboard')).toBeVisible()
  expect(errors).toEqual([])
})

test('独立发布页提供智慧公园控制，示例状态不向后台发送控制请求',async({page})=>{
  const p=createSmartParkPage(),projectId='2026121082770000011',pageId='2026121082770000022'
  const project={schema:'xutu-studio',version:1,id:'published-smart-park',name:p.name,projectId,activePageId:p.id,pages:[{...p,projectPageId:pageId}]}
  const row={projectId,projectPageId:pageId,projectPageName:p.name,parentId:'-1',orderNum:1,type:'2',deployStatus:'1',componentInfo:JSON.stringify(project)}
  const writes:string[]=[]
  page.on('request',r=>{if(r.url().includes('/api/')&&!['GET','HEAD'].includes(r.method())&&!r.url().includes('/getProjectPageTree'))writes.push(r.url())})
  await page.route('**/api/**',route=>{
    const path=new URL(route.request().url()).pathname.replace('/api','')
    if(path==='/scada/'+projectId)return route.fulfill({json:{code:200,data:{projectId,projectName:p.name,projectPageId:pageId}}})
    if(path==='/projectPage/getProjectPageTree')return route.fulfill({json:{code:200,data:[row]}})
    if(path==='/projectPage/'+pageId)return route.fulfill({json:{code:200,data:row}})
    return route.fallback()
  })
  await page.goto('/preview?projectId='+projectId+'&projectPageId='+pageId)
  await expect(page.getByTestId('published-runtime')).toBeVisible()
  const viewer=page.locator('.model-viewer')
  await expect(viewer).toHaveAttribute('data-ready','true')
  await page.getByRole('button',{name:'关闭全部公园喷灌',exact:true}).click()
  await expect(viewer).toHaveAttribute('data-smart-park-water','false')
  await page.getByRole('button',{name:'开启公园照明',exact:true}).click()
  await expect(viewer).toHaveAttribute('data-smart-park-lights','true')
  expect(writes).toEqual([])
})
