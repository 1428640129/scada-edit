import { test,expect } from './fixtures'
import { Box3,Mesh,MeshStandardMaterial } from 'three'
import { realisticScenes,legacySceneModels } from '../src/core/realistic-scene-catalog'
import { modelCatalog,parseModelSettings } from '../src/core/model-catalog'
import { createModelGeometry,disposeModelGeometry } from '../src/core/industrial-model-geometry'
import { createRealisticScenePage } from '../src/core/realistic-scene-pages'
import { updateEnvironmentScene,resetEnvironmentMotion } from '../src/core/environment-scenes'
import type { StudioPen } from '../src/core/types'
import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'

test('十套原模型保留独立入口，新写实环境使用不同类型与整幅画布',()=>{
  expect(modelCatalog.filter(m=>m.category==='原场景模型')).toHaveLength(10)
  const oldKinds=legacySceneModels.map(s=>s.kind as string)
  expect(realisticScenes).toHaveLength(10)
  for(const scene of realisticScenes){
    expect(oldKinds).not.toContain(scene.kind)
    const p=createRealisticScenePage(scene),pens=p.data.pens as StudioPen[]
    expect(pens).toHaveLength(1)
    expect([pens[0]!.x,pens[0]!.y,pens[0]!.width,pens[0]!.height]).toEqual([0,0,1920,1080])
    expect(parseModelSettings(pens[0]!.widget!.model)).toEqual(pens[0]!.widget!.model)
    const root=createModelGeometry(scene.kind,'#63827a',true),box=new Box3().setFromObject(root)
    expect(root.userData.presentation).toBe('realistic-environment');expect(root.userData.environmentVersion).toBe(2)
    expect(box.min.toArray().concat(box.max.toArray()).every(Number.isFinite)).toBe(true)
    const mats=new Set<MeshStandardMaterial>(),names:string[]=[]
    root.traverse(o=>{names.push(o.name);const m=(o as Mesh).material;if(m&&!Array.isArray(m)&&(m as MeshStandardMaterial).isMeshStandardMaterial)mats.add(m as MeshStandardMaterial)})
    expect([...mats].filter(m=>m.map&&m.bumpMap).length,scene.name).toBeGreaterThan(4)
    if(!['software_park','smart_campus','building_bms'].includes(scene.id)){
      expect(names).toContain('Continuous_industrial_floor')
      expect(names).not.toContain('Room_shell');expect(names).not.toContain('Room')
      expect(names.some(n=>/Natural_landscape_tree|Office_worktop|Sofa/.test(n))).toBe(false)
    }
    disposeModelGeometry(root)
  }
})

test('新版启动停机和灯光改变实际场景，九叶轮冷站与新风叶轮均可停止',()=>{
  for(const kind of ['environment-ahu','environment-chiller'] as const){
    const root=createModelGeometry(kind,'#63827a',true),axis=kind==='environment-chiller'?'y':'z',rotors:import('three').Object3D[]=[]
    root.traverse(o=>{if(o.name.startsWith('Rotor_'))rotors.push(o)})
    expect(rotors).toHaveLength(kind==='environment-chiller'?9:2)
    updateEnvironmentScene(root,.05,true,false,true);expect(rotors[0]!.rotation[axis]).toBeGreaterThan(0)
    if(kind==='environment-chiller'){
      const water:Mesh[]=[];root.traverse(o=>{if(o.name.endsWith('_Water'))water.push(o as Mesh)})
      expect(water.length).toBeGreaterThan(0)
      expect((water[0]!.material as MeshStandardMaterial).transparent).toBe(true)
      expect((water[0]!.material as MeshStandardMaterial).opacity).toBeGreaterThan(0)
    }
    for(let i=0;i<65;i++)updateEnvironmentScene(root,.05,false,false,false)
    const angle=rotors[0]!.rotation[axis];expect(updateEnvironmentScene(root,.05,false,false,false)).toBe(false)
    expect(rotors[0]!.rotation[axis]).toBe(angle)
    updateEnvironmentScene(root,.05,true,false,true);resetEnvironmentMotion(root)
    expect(updateEnvironmentScene(root,.05,false,false,false)).toBe(false)
    disposeModelGeometry(root)
  }
})

test('导出的十套新版包含纹理与环境网格，原文件保留',async()=>{
  test.skip(!existsSync('output/realistic-scenes-v2/glb'), '请先运行 node scripts/export-realistic-scenes.mjs 生成可选的导出产物')
  for(const [i,scene]of realisticScenes.entries()){
    const name=String(i+1).padStart(2,'0')+'_'+scene.name+'.glb'
    const bytes=await readFile('output/realistic-scenes-v2/glb/'+name),json=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)))
    expect(bytes.toString('utf8',0,4)).toBe('glTF');expect(bytes.readUInt32LE(8)).toBe(bytes.length)
    expect(json.images.length,scene.name).toBeGreaterThan(3)
    expect(json.nodes.some((n:any)=>/Continuous_|Building_forecourt/.test(n.name))).toBe(true)
    if(existsSync('output/realistic-scenes-v1/glb/'+name))expect((await readFile('output/realistic-scenes-v1/glb/'+name)).toString('utf8',0,4)).toBe('glTF')
  }
})

test('旧场景模型可添加，新写实卡片使用新模型与对应缩略图',async({page})=>{
  await page.goto('/')
  await page.getByRole('button',{name:'3D模型面板',exact:true}).click()
  await expect(page.locator('.model-library .symbol-group').filter({hasText:'原场景模型'}).locator('.model-card')).toHaveCount(10)
  await page.getByRole('button',{name:'添加3D模型 软件园区总览（原三维）',exact:true}).click()
  await expect(page.locator('.model-viewer')).toHaveAttribute('data-model-kind','realistic-park')
  await expect(page.locator('.model-viewer')).toHaveAttribute('data-ready','true')
  await page.getByRole('button',{name:'场景面板',exact:true}).click()
  await page.getByRole('button',{name:'写实三维',exact:true}).click()
  await expect(page.locator('[data-scene-type="realistic"]')).toHaveCount(10)
  for(const scene of realisticScenes){
    const card=page.getByRole('button',{name:'使用三维场景 '+scene.name,exact:true})
    await expect(card.locator('img')).toHaveAttribute('src',new RegExp(scene.kind+'\\.png$'))
    expect(await card.locator('img').evaluate((img:HTMLImageElement)=>img.complete&&img.naturalWidth>0)).toBe(true)
  }
  await page.getByRole('button',{name:'使用三维场景 中央空调冷站',exact:true}).click()
  const viewer=page.locator('.model-viewer')
  await expect(viewer).toHaveAttribute('data-model-kind','environment-chiller');await expect(viewer).toHaveAttribute('data-realistic-environment','true')
  await page.getByRole('button',{name:'预览',exact:true}).click()
  await page.getByRole('button',{name:'启动场景设备',exact:true}).click();await expect(viewer).toHaveAttribute('data-scene-running','true')
  await page.getByRole('button',{name:'停止场景设备',exact:true}).click();await expect(viewer).toHaveAttribute('data-scene-running','false')
})
