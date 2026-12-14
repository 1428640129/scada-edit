import { test, expect } from './fixtures'
import { Box3, Mesh, Vector3 } from 'three'
import { realisticScenes, legacySceneModels } from '../src/core/realistic-scene-catalog'
import { createRealisticScenePage } from '../src/core/realistic-scene-pages'
import { createModelGeometry, disposeModelGeometry } from '../src/core/industrial-model-geometry'
import { updateRealisticScene, resetRealisticSceneMotion } from '../src/core/realistic-scenes'
import { sceneBackgrounds } from '../src/core/scene-background-catalog'
import { parseProject } from '../src/core/project'
import type { StudioPen } from '../src/core/types'
import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'

test('十套三维与底图一一对应，采用独立设备网格，技术机房不含绿植与办公家具',()=>{
  expect(realisticScenes.map(s=>s.id)).toEqual(sceneBackgrounds.map(s=>s.id))
  for(const scene of legacySceneModels){
    const root=createModelGeometry(scene.kind,'#3d69a0',false)
    const bounds=new Box3().setFromObject(root),size=bounds.getSize(new Vector3())
    expect(size.toArray().every(n=>Number.isFinite(n)&&n>0)).toBe(true)
    let meshes=0;const names:string[]=[]
    root.traverse(object=>{names.push(object.name);if((object as Mesh).isMesh)meshes++})
    expect(meshes,scene.name).toBeGreaterThan(100)
    expect(root.userData.presentation).toBe('matte-chiller-room')
    if(['ahu_fresh_air','water_pump_room','electrical_distribution','underground_parking','data_center','fire_pump_room'].includes(scene.id)){
      expect(names.some(n=>/Landscape_tree|Office_worktop|Office_chair|Sofa/.test(n)),scene.name).toBe(false)
    }
    disposeModelGeometry(root)
  }
  const pages=realisticScenes.map(createRealisticScenePage),saved={schema:'xutu-studio',version:1,id:'all-realistic',name:'三维',activePageId:pages[0]!.id,pages}
  const json=JSON.stringify(saved);expect(json.length).toBeLessThan(100000)
  const parsed=parseProject(json)
  parsed.pages.forEach((p,i)=>{
    expect([p.data.width,p.data.height]).toEqual([1920,1080])
    const model=(p.data.pens as StudioPen[]).find(p=>p.widget?.kind==='model3d')!
    expect(model.widget!.model!.kind).toBe(realisticScenes[i]!.kind)
    expect(model.widget!.theme).toBe('dark');expect(model.widget!.model!.showGrid).toBe(false)
  })
})

test('叶轮独立缓启停，退出运行后转动停止',()=>{
  const root=createModelGeometry('realistic-ahu','#3d69a0',false)
  const rotors:import('three').Object3D[]=[];root.traverse(o=>{if(o.name.startsWith('Rotor_'))rotors.push(o)})
  expect(rotors).toHaveLength(2)
  updateRealisticScene(root,.05,true,false,false);expect(rotors[0]!.rotation.z).toBeGreaterThan(0)
  for(let i=0;i<40;i++)updateRealisticScene(root,.05,false,false,false)
  const stopped=rotors[0]!.rotation.z;updateRealisticScene(root,.05,false,false,true);expect(rotors[0]!.rotation.z).toBe(stopped)
  updateRealisticScene(root,.05,true,false,false);resetRealisticSceneMotion(root)
  const reset=rotors[0]!.rotation.z
  expect(updateRealisticScene(root,.05,false,false,false)).toBe(false)
  expect(rotors[0]!.rotation.z).toBe(reset)
  disposeModelGeometry(root)
})

test('已导出的原版十个GLB包含有效几何和动画',async()=>{
  test.skip(!existsSync(path.resolve('output/realistic-scenes-v1/glb')), '原版GLB为可选的本地导出产物，不随源码提交')
  for(const [i,scene] of legacySceneModels.entries()){
    const stem=String(i+1).padStart(2,'0')+'_'+scene.name
    const bytes=await readFile(path.resolve('output/realistic-scenes-v1/glb/'+stem+'.glb'))
    expect(bytes.toString('utf8',0,4)).toBe('glTF')
    const json=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)))
    expect(bytes.readUInt32LE(8)).toBe(bytes.length)
    expect(json.nodes.length,scene.name).toBeGreaterThan(100)
    // The exporter deduplicates repeated windows and fasteners. Validate actual
    // vertex data and hierarchy rather than counting unique mesh definitions.
    const vertices=json.meshes.flatMap((m:any)=>m.primitives).reduce((sum:number,p:any)=>sum+json.accessors[p.attributes.POSITION].count,0)
    expect(vertices,scene.name).toBeGreaterThan(1000)
    expect(json.nodes.some((n:any)=>n.name==='Room_shell'||n.name==='Landscape_site'||n.name==='Building_foundation'||n.name==='Matte_Chiller_Plant')).toBe(true)
    if(scene.kind==='realistic-ahu')expect(json.animations[0].channels).toHaveLength(2)
    if(scene.kind==='realistic-data-center')expect(json.animations[0].channels).toHaveLength(10)
    if(scene.kind==='chiller-plant')expect(json.animations[0].channels).toHaveLength(9)
  }
})

test('场景库十套写实三维可创建、渲染、保存重开与运行，风机启停和GLB导出正常',async({page})=>{
  test.setTimeout(120000)
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&/shader|WebGL|VALIDATE/.test(m.text()))errors.push(m.text())})
  await page.goto('/');await page.getByRole('button',{name:'场景面板',exact:true}).click()
  await page.getByRole('button',{name:'写实三维',exact:true}).click()
  await expect(page.locator('[data-scene-type="realistic"]')).toHaveCount(10)
  await page.getByRole('textbox',{name:'搜索场景',exact:true}).fill('不锈钢')
  await expect(page.locator('[data-scene-type="realistic"]')).toHaveCount(1)
  await expect(page.locator('[data-scene-type="realistic"]')).toContainText('给排水泵房')
  await page.getByRole('textbox',{name:'搜索场景',exact:true}).fill('')
  const viewer=page.locator('.model-viewer')
  for(const scene of realisticScenes){
    await page.getByRole('button',{name:'使用三维场景 '+scene.name,exact:true}).click()
    await expect(viewer).toHaveAttribute('data-model-kind',scene.kind)
    await expect(viewer).toHaveAttribute('data-ready','true');await expect(viewer).toHaveAttribute('data-realistic-scene','true')
    await expect(page.locator('.model-error')).toHaveCount(0)
  }
  await page.getByRole('button',{name:'使用三维场景 空调新风机房',exact:true}).click()
  await expect(viewer).toHaveAttribute('data-ready','true')
  await page.getByRole('button',{name:'预览',exact:true}).click()
  await expect(viewer).toHaveAttribute('data-scene-running','false')
  await page.getByRole('button',{name:'启动场景设备',exact:true}).click()
  await expect(viewer).toHaveAttribute('data-scene-running','true')
  await page.getByRole('button',{name:'停止场景设备',exact:true}).click()
  await expect(viewer).toHaveAttribute('data-scene-running','false')
  const download=page.waitForEvent('download');await page.getByRole('button',{name:'导出写实场景GLB',exact:true}).click()
  expect((await download).suggestedFilename()).toBe('environment-ahu.glb')
  await page.getByRole('button',{name:'关闭场景灯光',exact:true}).click();await expect(viewer).toHaveAttribute('data-scene-lights','false')
  await page.getByRole('button',{name:'开启场景灯光',exact:true}).click();await expect(viewer).toHaveAttribute('data-scene-lights','true')
  await page.getByRole('button',{name:'返回编辑',exact:true}).click();await page.getByRole('button',{name:'保存',exact:true}).click()
  await page.reload();await expect(viewer).toHaveAttribute('data-model-kind','environment-ahu');await expect(viewer).toHaveAttribute('data-ready','true')
  expect(errors).toEqual([])
})

test('独立发布页可加载写实新风机房并启停设备，不依赖编辑器开发服务',async({page})=>{
  const p=createRealisticScenePage(realisticScenes[4]!),projectId='2026128374223949826',pageId='2026128374223949881'
  const project={schema:'xutu-studio',version:1,id:'published-realistic',name:p.name,projectId,activePageId:p.id,pages:[{...p,projectPageId:pageId}]}
  const row={projectId,projectPageId:pageId,projectPageName:p.name,parentId:'-1',orderNum:1,type:'2',deployStatus:'1',componentInfo:JSON.stringify(project)}
  await page.route('**/api/**',route=>{
    const pathname=new URL(route.request().url()).pathname.replace('/api','')
    if(pathname==='/scada/'+projectId)return route.fulfill({json:{code:200,data:{projectId,projectName:p.name,projectPageId:pageId}}})
    if(pathname==='/projectPage/getProjectPageTree')return route.fulfill({json:{code:200,data:[row]}})
    if(pathname==='/projectPage/'+pageId)return route.fulfill({json:{code:200,data:row}})
    return route.fallback()
  })
  await page.goto('/preview?projectId='+projectId+'&projectPageId='+pageId)
  await expect(page.getByTestId('published-runtime')).toBeVisible()
  const viewer=page.locator('.model-viewer')
  await expect(viewer).toHaveAttribute('data-model-kind','environment-ahu');await expect(viewer).toHaveAttribute('data-ready','true')
  await page.getByRole('button',{name:'启动场景设备',exact:true}).click();await expect(viewer).toHaveAttribute('data-scene-running','true')
  await page.getByRole('button',{name:'停止场景设备',exact:true}).click();await expect(viewer).toHaveAttribute('data-scene-running','false')
})
