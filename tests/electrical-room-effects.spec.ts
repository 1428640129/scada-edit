import {test,expect} from './fixtures'
import {Mesh,MeshStandardMaterial,type DataTexture} from 'three'
import {createModelGeometry,disposeModelGeometry} from '../src/core/industrial-model-geometry'
import {updateEnvironmentScene,environmentElectrical,resetEnvironmentMotion} from '../src/core/environment-scenes'
import {realisticScenes,realisticSceneCapabilities} from '../src/core/realistic-scene-catalog'
import {createRealisticScenePage} from '../src/core/realistic-scene-pages'
import type {StudioPen} from '../src/core/types'

test('变配电室送电驱动仪表、灯和线路，断电后停止且设备本体保持静止',()=>{
  const root=createModelGeometry('environment-electrical','#63827a',true),transformer=root.getObjectByName('Transformer_1')!,position=transformer.position.clone(),rotation=transformer.quaternion.clone()
  expect(realisticSceneCapabilities('environment-electrical').process).toBe(true);expect(root.userData.animated).toBe(true)
  expect(environmentElectrical(root)).toMatchObject({phase:'off',level:0,energized:false,cabinets:10,transformers:2})
  const flow=root.getObjectByName('Electrical_HV_bus_Energy') as Mesh,flowMaterial=flow.material as MeshStandardMaterial,texture=flowMaterial.map as DataTexture
  const lamps:MeshStandardMaterial[]=[],meters:MeshStandardMaterial[]=[]
  root.traverse(o=>{const mat=(o as Mesh).material as MeshStandardMaterial;if(mat?.name==='Electrical_run_indicator')lamps.push(mat);if(mat?.name==='Electrical_meter_display')meters.push(mat)})
  expect(lamps).toHaveLength(10);expect(meters).toHaveLength(10);expect(flow.visible).toBe(false)
  const start=texture.offset.x
  for(let i=0;i<20;i++)expect(updateEnvironmentScene(root,.05,true,false,true)).toBe(true)
  expect(environmentElectrical(root)).toMatchObject({phase:'on',level:1,energized:true})
  expect(flow.visible).toBe(true);expect(flowMaterial.opacity).toBeGreaterThan(.5);expect(texture.offset.x).not.toBe(start)
  expect(lamps.every(m=>m.emissiveIntensity>0)).toBe(true);expect(meters[0]!.emissiveIntensity).toBeGreaterThan(0)
  updateEnvironmentScene(root,.05,true,false,false)
  expect(environmentElectrical(root)?.energized).toBe(true);expect(flow.visible).toBe(true)
  for(let i=0;i<20;i++)updateEnvironmentScene(root,.05,false,false,true)
  expect(environmentElectrical(root)).toMatchObject({phase:'off',level:0,energized:false})
  const stopped=texture.offset.x
  expect(updateEnvironmentScene(root,.05,false,false,true)).toBe(false);expect(texture.offset.x).toBe(stopped)
  expect(flow.visible).toBe(false);expect(flowMaterial.opacity).toBe(0);expect(lamps.every(m=>m.emissiveIntensity===0)).toBe(true)
  expect(transformer.position.equals(position)).toBe(true);expect(transformer.quaternion.equals(rotation)).toBe(true)
  updateEnvironmentScene(root,.05,true,false,true);resetEnvironmentMotion(root);expect(environmentElectrical(root)?.phase).toBe('off')
  disposeModelGeometry(root)
})

test('变配电室在预览可送断电、单独关闭房间灯，并保存重开',async({page})=>{
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&/WebGL|shader/.test(m.text()))errors.push(m.text())})
  await page.goto('/');await page.getByRole('button',{name:'场景面板',exact:true}).click();await page.getByRole('button',{name:'写实三维',exact:true}).click()
  await page.getByRole('button',{name:'使用三维场景 变配电室',exact:true}).click()
  const viewer=page.locator('.model-viewer'),canvas=viewer.locator('canvas')
  await expect(viewer).toHaveAttribute('data-ready','true');await expect(page.getByLabel('变配电室运行状态')).toBeVisible()
  await page.getByRole('button',{name:'预览',exact:true}).click();await expect(viewer).toHaveAttribute('data-electrical-phase','off')
  await page.getByRole('button',{name:'变配电室送电',exact:true}).click()
  await expect(viewer).toHaveAttribute('data-electrical-phase','on')
  const capture=()=>canvas.screenshot({style:'.environment-electrical-panel{visibility:hidden!important}'})
  const moving=await capture();await page.waitForTimeout(180);expect((await capture()).equals(moving)).toBe(false)
  await page.getByRole('button',{name:'关闭场景灯光',exact:true}).click()
  await expect(viewer).toHaveAttribute('data-electrical-phase','on');await expect(viewer).toHaveAttribute('data-scene-lights','false')
  await page.getByRole('button',{name:'变配电室断电',exact:true}).click();await expect(viewer).toHaveAttribute('data-electrical-phase','off')
  const stopped=await capture();await page.waitForTimeout(180);expect((await capture()).equals(stopped)).toBe(true)
  await page.getByRole('button',{name:'返回编辑',exact:true}).click();await page.getByRole('button',{name:'保存',exact:true}).click();await page.reload()
  await expect(viewer).toHaveAttribute('data-ready','true');await expect(viewer).toHaveAttribute('data-electrical-phase','off')
  expect(errors).toEqual([])
})

test('发布页能送断电，默认送电配置保存，控制不调用后台设备接口',async({page})=>{
  const p=createRealisticScenePage(realisticScenes[6]!),model=(p.data.pens as StudioPen[])[0]!.widget!.model!
  model.processRunning=true
  const projectId='2026121157790001',pageId='2026121157790002',project={schema:'xutu-studio',version:1,id:'electrical-runtime',name:p.name,projectId,activePageId:p.id,pages:[{...p,projectPageId:pageId}]}
  const row={projectId,projectPageId:pageId,projectPageName:p.name,parentId:'-1',orderNum:1,type:'2',deployStatus:'1',componentInfo:JSON.stringify(project)},writes:string[]=[]
  page.on('request',r=>{if(r.url().includes('/api/')&&!['GET','HEAD'].includes(r.method())&&!r.url().includes('/getProjectPageTree'))writes.push(r.url())})
  await page.route('**/api/**',route=>{
    const path=new URL(route.request().url()).pathname.replace('/api','')
    if(path==='/scada/'+projectId)return route.fulfill({json:{code:200,data:{projectId,projectName:p.name,projectPageId:pageId}}})
    if(path==='/projectPage/getProjectPageTree')return route.fulfill({json:{code:200,data:[row]}})
    if(path==='/projectPage/'+pageId)return route.fulfill({json:{code:200,data:row}})
    return route.fallback()
  })
  await page.goto('/preview?projectId='+projectId+'&projectPageId='+pageId)
  const viewer=page.locator('.model-viewer');await expect(viewer).toHaveAttribute('data-ready','true');await expect(viewer).toHaveAttribute('data-electrical-phase','on')
  await page.getByRole('button',{name:'变配电室断电',exact:true}).click();await expect(viewer).toHaveAttribute('data-electrical-phase','off')
  await page.getByRole('button',{name:'变配电室送电',exact:true}).click();await expect(viewer).toHaveAttribute('data-electrical-phase','on')
  expect(writes).toEqual([])
})
