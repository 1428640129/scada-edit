import { test, expect } from './fixtures'
import { Group, Mesh, PlaneGeometry, MeshStandardMaterial } from 'three'
import { createWidget } from '../src/core/widgets'
import { createModelSettings, parseModelSettings } from '../src/core/model-catalog'
import { installSoftwareParkDynamics, softwareParkDynamics, updateSoftwareParkDynamics } from '../src/core/software-park-dynamics'
import path from 'node:path'
import { mkdir, writeFile } from 'node:fs/promises'

test('三维水面与窗灯只操作各自材质，停水冻结时间，关灯恢复原色，配置可保存', () => {
  const root = new Group(), water = new Mesh(new PlaneGeometry(2,2),new MeshStandardMaterial()), facade = new Mesh(new PlaneGeometry(2,2),new MeshStandardMaterial())
  water.name='地面'; facade.name='A1'; root.add(water,facade)
  water.material.name='M_24___Default.001'; facade.material.name='M_24___Default.001'
  facade.material.emissive.set('#041722'); facade.material.emissiveIntensity=.08; facade.material.opacity=.9
  const geometry = water.geometry, color = facade.material.emissive.clone()
  installSoftwareParkDynamics(root)
  expect(softwareParkDynamics(root)).toEqual({water:1,windows:1})
  expect(water.geometry).toBe(geometry)
  const shader = {uniforms:{},vertexShader:'#include <worldpos_vertex>',fragmentShader:'#include <normal_fragment_begin>'} as any
  water.material.onBeforeCompile(shader,{} as any)
  expect(shader.fragmentShader).toContain('sin(a) * sin(b)')
  expect(updateSoftwareParkDynamics(root,.05,true,true)).toBe(true)
  expect(shader.uniforms.parkWaterTime.value).toBe(.05)
  expect(facade.material.emissiveIntensity).toBe(.65)
  updateSoftwareParkDynamics(root,.05,false,false)
  expect(shader.uniforms.parkWaterTime.value).toBe(.05)
  expect(facade.material.emissive.equals(color)).toBe(true); expect(facade.material.opacity).toBe(.9)
  const second = new Group(); expect(updateSoftwareParkDynamics(second,1,true,true)).toBe(false)
  expect(createModelSettings('park')).toMatchObject({parkWaterRunning:true,parkLightsOn:false})
  expect(parseModelSettings({...createModelSettings('park'),parkWaterRunning:false,parkLightsOn:true})).toMatchObject({parkWaterRunning:false,parkLightsOn:true})
})

test('真实三维软件园波纹会动、可停止，开关窗灯不改变视角，退出后恢复设计设置', async ({page}) => {
  const widget = createWidget('model3d','智慧软件园'); widget.theme='dark'
  widget.model = {...createModelSettings('park'),showGrid:false}
  await page.addInitScript(widget => localStorage.setItem('xutu-studio.project.v1',JSON.stringify({schema:'xutu-studio',version:1,id:'park-effects',name:'三维园区动态',activePageId:'main',pages:[{id:'main',name:'软件园水景灯光',data:{width:1280,height:720,scale:1,x:0,y:0,origin:{x:0,y:0},pens:[{id:'park',name:'studioWidget',x:100,y:50,width:960,height:600,widget}]}}]})),widget)
  const errors: string[]=[]; page.on('pageerror',e=>errors.push(e.message))
  page.on('console',message=>{if(message.type()==='error'&&/shader|GL_INVALID|VALIDATE_STATUS/.test(message.text())) errors.push(message.text())})
  await page.goto('/')
  const viewer=page.locator('.model-viewer'), canvas=viewer.locator('canvas')
  // Sample only the model; native buttons overlay the bottom of the canvas and
  // their focus rings change when a different control is clicked.
  const snapshot = async () => {
    const r = (await canvas.boundingBox())!
    return page.screenshot({clip:{x:r.x,y:r.y,width:r.width,height:r.height-65}})
  }
  await expect(viewer).toHaveAttribute('data-model-source','asset'); await expect(viewer).toHaveAttribute('data-ready','true')
  await page.getByRole('button',{name:'预览',exact:true}).click(); await page.mouse.move(0,0)
  await expect(viewer).toHaveAttribute('data-water-running','true'); await expect(viewer).toHaveAttribute('data-lights-on','false')
  const initial=await snapshot()
  await expect.poll(async()=>!(await snapshot()).equals(initial),{intervals:[150]}).toBe(true)
  await page.getByRole('button',{name:'停止三维园区水景',exact:true}).click(); await page.mouse.move(0,0)
  await expect(viewer).toHaveAttribute('data-water-running','false')
  await page.waitForTimeout(100)
  const stopped=await snapshot(); await page.waitForTimeout(180); expect((await snapshot()).equals(stopped)).toBe(true)
  const output=path.resolve('output/software-park-effects-v1'); await mkdir(output,{recursive:true})
  await canvas.screenshot({path:path.join(output,'三维软件园-关灯.png')})
  await page.getByRole('button',{name:'开启三维园区灯光',exact:true}).click(); await page.mouse.move(0,0)
  await expect(viewer).toHaveAttribute('data-lights-on','true')
  await expect.poll(async()=>!(await snapshot()).equals(stopped)).toBe(true)
  await canvas.screenshot({path:path.join(output,'三维软件园-开灯.png')})
  await page.getByRole('button',{name:'关闭三维园区灯光',exact:true}).click(); await page.mouse.move(0,0)
  await expect(viewer).toHaveAttribute('data-lights-on','false')
  const restored = await snapshot()
  const diff = await page.evaluate(async sources => {
    const images = await Promise.all(sources.map(async src => {const image=new Image();image.src=src;await image.decode();const c=document.createElement('canvas');c.width=image.width;c.height=image.height;const ctx=c.getContext('2d')!;ctx.drawImage(image,0,0);return ctx.getImageData(0,0,c.width,c.height).data}))
    let sum=0,max=0,count=0
    for(let i=0;i<images[0]!.length;i++){const value=Math.abs(images[0]![i]!-images[1]![i]!);sum+=value;max=Math.max(max,value);if(value)count++}
    return {mean:sum/images[0]!.length,max,count}
  },[stopped,restored].map(buffer=>'data:image/png;base64,'+buffer.toString('base64')))
  // Switching GPU emission uniforms can round a few antialiased samples by 1–2
  // RGB levels. The geometry, water clock and camera must otherwise be identical.
  expect(diff.mean).toBeLessThan(.001); expect(diff.max).toBeLessThanOrEqual(3)
  await page.getByRole('button',{name:'启动三维园区水景',exact:true}).click(); await page.mouse.move(0,0)
  await expect.poll(async()=>!(await snapshot()).equals(stopped),{intervals:[150]}).toBe(true)
  await page.getByRole('button',{name:'开启三维园区灯光',exact:true}).click()
  await page.getByRole('button',{name:'返回编辑',exact:true}).click()
  await expect(viewer).toHaveAttribute('data-water-running','false'); await expect(viewer).toHaveAttribute('data-lights-on','false')
  await page.getByRole('button',{name:'保存',exact:true}).click(); await page.reload()
  await expect(viewer).toHaveAttribute('data-ready','true')
  expect(await page.evaluate(()=>(window as any).meta2d.findOne('park').widget.model)).toMatchObject({parkWaterRunning:true,parkLightsOn:false})
  await writeFile(path.join(output,'三维软件园水景灯光可导入项目.json'),await page.evaluate(()=>localStorage.getItem('xutu-studio.project.v1')!))
  expect(errors).toEqual([])
})
