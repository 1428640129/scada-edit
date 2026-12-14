import {test,expect} from './fixtures'
import {type Group,type Object3D} from 'three'
import {createModelGeometry,disposeModelGeometry} from '../src/core/industrial-model-geometry'
import {createRealisticScenePage} from '../src/core/realistic-scene-pages'
import {realisticScenes,realisticSceneCapabilities} from '../src/core/realistic-scene-catalog'
import {updateEnvironmentScene,resetEnvironmentMotion,environmentElevator,selectEnvironmentElevatorFloor,setEnvironmentElevatorRunning} from '../src/core/environment-scenes'
import type {EnvironmentModelKind} from '../src/core/environment-catalog'

test('所有含风机和水泵的新版场景具有实际转动、减速与停机能力',()=>{
  const cases:[EnvironmentModelKind,number,'x'|'y'|'z'][]=[['environment-park',8,'z'],['environment-campus',8,'z'],['environment-building',3,'z'],['environment-chiller',9,'y'],['environment-ahu',2,'z'],['environment-water-pump',3,'x'],['environment-fire-pump',3,'x'],['environment-parking',2,'z'],['environment-data-center',10,'z']]
  for(const [kind,count,axis]of cases){
    const root=createModelGeometry(kind,'#63827a',true),rotors:Object3D[]=[]
    root.traverse(o=>{if(o instanceof Object&&o.type==='Group'&&o.name.startsWith('Rotor_'))rotors.push(o)})
    expect(rotors,kind).toHaveLength(count);expect(root.userData.animated,kind).toBe(true);expect(realisticSceneCapabilities(kind).process).toBe(true)
    const initial=rotors[0]!.rotation[axis]
    for(let i=0;i<8;i++)updateEnvironmentScene(root,.05,true,false,true)
    expect(rotors[0]!.rotation[axis],kind).not.toBe(initial)
    const moving=rotors[0]!.rotation[axis]
    expect(updateEnvironmentScene(root,.05,false,false,true),kind).toBe(true);expect(rotors[0]!.rotation[axis],kind).not.toBe(moving)
    for(let i=0;i<100;i++)updateEnvironmentScene(root,.05,false,false,true)
    const stopped=rotors[0]!.rotation[axis];expect(updateEnvironmentScene(root,.05,false,false,true),kind).toBe(false)
    expect(rotors[0]!.rotation[axis],kind).toBe(stopped)
    disposeModelGeometry(root)
  }
  expect(realisticSceneCapabilities('environment-electrical').process).toBe(true)
})

test('电梯先关门再升降，到达五层开门，暂停后保持位置且可恢复和复位',()=>{
  const root=createModelGeometry('environment-building','#63827a',true),car=root.getObjectByName('Elevator_car') as Group
  expect(root.userData.officeStyle).toBe('modern-tech');expect(environmentElevator(root)).toMatchObject({floor:1,target:1,phase:'idle',doors:1})
  expect(Math.abs(root.getObjectByName('Landing_1_door_0')!.position.x)+.53).toBeLessThanOrEqual(1.46)
  expect(selectEnvironmentElevatorFloor(root,0)).toBe(false);expect(selectEnvironmentElevatorFloor(root,6)).toBe(false);expect(selectEnvironmentElevatorFloor(root,NaN)).toBe(false)
  expect(selectEnvironmentElevatorFloor(root,5)).toBe(true)
  const original=car.position.y
  for(let i=0;i<5;i++)updateEnvironmentScene(root,.05,false,false,true)
  expect(car.position.y).toBe(original);expect(environmentElevator(root)?.doors).toBeLessThan(1)
  for(let i=0;i<30;i++)updateEnvironmentScene(root,.05,false,false,true)
  expect(car.position.y).toBeGreaterThan(original);expect(environmentElevator(root)?.doors).toBe(0)
  setEnvironmentElevatorRunning(root,false);const paused=car.position.y
  for(let i=0;i<30;i++)expect(updateEnvironmentScene(root,.05,false,false,true)).toBe(false)
  expect(car.position.y).toBe(paused)
  selectEnvironmentElevatorFloor(root,5)
  for(let i=0;i<300;i++)updateEnvironmentScene(root,.05,false,false,true)
  expect(environmentElevator(root)).toMatchObject({floor:5,target:5,phase:'idle',doors:1})
  expect(car.position.y).toBeCloseTo(11.1)
  setEnvironmentElevatorRunning(root,true)
  for(let i=0;i<120;i++)updateEnvironmentScene(root,.05,false,false,true)
  expect(car.position.y).toBeLessThan(11.1)
  resetEnvironmentMotion(root);expect(environmentElevator(root)).toMatchObject({floor:1,target:1,phase:'idle',doors:1})
  expect(car.position.y).toBeCloseTo(.3)
  disposeModelGeometry(root)
})

test('办公楼电梯控制可选层、暂停和自动巡层，退出预览后复位',async({page})=>{
  test.setTimeout(90000)
  const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message))
  await page.goto('/');await page.getByRole('button',{name:'场景面板',exact:true}).click();await page.getByRole('button',{name:'写实三维',exact:true}).click()
  await page.getByRole('button',{name:'使用三维场景 办公楼楼控剖面',exact:true}).click()
  const viewer=page.locator('.model-viewer'),panel=page.getByLabel('办公楼电梯控制'),canvas=viewer.locator('canvas')
  await expect(viewer).toHaveAttribute('data-ready','true');await expect(panel).toBeVisible()
  await expect(page.getByRole('button',{name:'电梯前往5层',exact:true})).toBeDisabled()
  await page.getByRole('button',{name:'预览',exact:true}).click()
  await page.getByRole('button',{name:'电梯前往5层',exact:true}).click();await expect(viewer).toHaveAttribute('data-elevator-target','5')
  await expect(viewer).toHaveAttribute('data-elevator-phase','moving',{timeout:15000})
  await page.getByRole('button',{name:'暂停办公楼电梯',exact:true}).click();await expect(viewer).toHaveAttribute('data-elevator-phase','paused')
  const position=await viewer.getAttribute('data-elevator-position'),capture=()=>canvas.screenshot({style:'.environment-elevator-panel{visibility:hidden!important}'})
  const still=await capture();await page.waitForTimeout(150);expect((await capture()).equals(still)).toBe(true)
  expect(await viewer.getAttribute('data-elevator-position')).toBe(position)
  await page.getByRole('button',{name:'电梯前往5层',exact:true}).click()
  await expect.poll(()=>viewer.getAttribute('data-elevator-position')).not.toBe(position)
  expect((await capture()).equals(still)).toBe(false)
  await expect(viewer).toHaveAttribute('data-elevator-floor','5',{timeout:20000})
  await expect(viewer).toHaveAttribute('data-elevator-phase','idle',{timeout:10000})
  await page.getByRole('button',{name:'运行办公楼电梯',exact:true}).click()
  await expect(viewer).toHaveAttribute('data-elevator-target','4')
  await page.getByRole('button',{name:'返回编辑',exact:true}).click();await expect(viewer).toHaveAttribute('data-elevator-floor','1')
  await page.getByRole('button',{name:'保存',exact:true}).click();await page.reload()
  await expect(viewer).toHaveAttribute('data-ready','true');await expect(viewer).toHaveAttribute('data-elevator-floor','1')
  expect(errors).toEqual([])
})

test('发布页办公楼电梯无需编辑器开发模块即可控制',async({page})=>{
  test.setTimeout(60000)
  const p=createRealisticScenePage(realisticScenes[2]!),projectId='2026121157700001',pageId='2026121157700002'
  const project={schema:'xutu-studio',version:1,id:'office-elevator-runtime',name:p.name,projectId,activePageId:p.id,pages:[{...p,projectPageId:pageId}]}
  const row={projectId,projectPageId:pageId,projectPageName:p.name,parentId:'-1',orderNum:1,type:'2',deployStatus:'1',componentInfo:JSON.stringify(project)}
  await page.route('**/api/**',route=>{
    const path=new URL(route.request().url()).pathname.replace('/api','')
    if(path==='/scada/'+projectId)return route.fulfill({json:{code:200,data:{projectId,projectName:p.name,projectPageId:pageId}}})
    if(path==='/projectPage/getProjectPageTree')return route.fulfill({json:{code:200,data:[row]}})
    if(path==='/projectPage/'+pageId)return route.fulfill({json:{code:200,data:row}})
    return route.fallback()
  })
  await page.goto('/preview?projectId='+projectId+'&projectPageId='+pageId)
  const viewer=page.locator('.model-viewer');await expect(viewer).toHaveAttribute('data-ready','true')
  await page.getByRole('button',{name:'电梯前往2层',exact:true}).click()
  await expect(viewer).toHaveAttribute('data-elevator-floor','2',{timeout:15000})
  await expect(viewer).toHaveAttribute('data-elevator-phase','idle',{timeout:10000})
})

test('发布页车库新增排风机可启停',async({page})=>{
  const p=createRealisticScenePage(realisticScenes[7]!),projectId='2026121157710001',pageId='2026121157710002'
  const project={schema:'xutu-studio',version:1,id:'garage-fan-runtime',name:p.name,projectId,activePageId:p.id,pages:[{...p,projectPageId:pageId}]}
  const row={projectId,projectPageId:pageId,projectPageName:p.name,parentId:'-1',orderNum:1,type:'2',deployStatus:'1',componentInfo:JSON.stringify(project)}
  await page.route('**/api/**',route=>{
    const path=new URL(route.request().url()).pathname.replace('/api','')
    if(path==='/scada/'+projectId)return route.fulfill({json:{code:200,data:{projectId,projectName:p.name,projectPageId:pageId}}})
    if(path==='/projectPage/getProjectPageTree')return route.fulfill({json:{code:200,data:[row]}})
    if(path==='/projectPage/'+pageId)return route.fulfill({json:{code:200,data:row}})
    return route.fallback()
  })
  await page.goto('/preview?projectId='+projectId+'&projectPageId='+pageId)
  const viewer=page.locator('.model-viewer');await expect(viewer).toHaveAttribute('data-ready','true')
  await page.getByRole('button',{name:'启动场景设备',exact:true}).click();await expect(viewer).toHaveAttribute('data-scene-running','true')
  await page.getByRole('button',{name:'停止场景设备',exact:true}).click();await expect(viewer).toHaveAttribute('data-scene-running','false')
})
