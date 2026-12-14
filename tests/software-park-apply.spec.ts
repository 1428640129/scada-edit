import { test, expect } from './fixtures'
import { readFile } from 'node:fs/promises'
import { createBackgroundScenePage } from '../src/core/scene-backgrounds'
import { findSceneBackground } from '../src/core/scene-background-catalog'
import { parseProject } from '../src/core/project'
import { isSoftwareParkBackground, softwareParkEffectAdditions } from '../src/core/software-park-scene'
import type { StudioPen } from '../src/core/types'

function customProject() {
  const p = createBackgroundScenePage(findSceneBackground('software_park')!)
  p.data.pens = p.data.pens.slice(0,3)
  const note:StudioPen = { id:'custom-note', name:'text', label:'自定义文字', text:'保留园区现有配置', x:1400, y:930, width:360, height:32 }
  p.data.pens.push(note)
  return { schema:'xutu-studio', version:1, id:'park-current', name:'当前软件园', activePageId:p.id, pages:[p] }
}

test('当前页补充效果不覆盖自定义组件，重复应用不新增图层，缩放翻转和旋转保持对位',()=>{
  const p=customProject(),pens=p.pages[0]!.data.pens as StudioPen[],background=pens[0]!
  const original=JSON.stringify(pens),added=softwareParkEffectAdditions(pens,background)
  expect(JSON.stringify(pens)).toBe(original)
  expect(added.filter(p=>p.studioAnimation?.kind==='water')).toHaveLength(3)
  expect(added.filter(p=>p.studioLight)).toHaveLength(2)
  expect(added.find(p=>p.label==='园区窗灯熄灭底色')?.image).toMatch(/^data:image\/png;base64,/)
  expect(softwareParkEffectAdditions([...pens,...added],background)).toEqual([])
  const ids=new Set([...pens,...added].map(p=>p.id))
  for(const pen of added)for(const event of pen.studioEvents??[])expect(ids.has(event.targetId)).toBe(true)
  const small={...background,x:100,y:80,width:960,height:540}
  const scaled=softwareParkEffectAdditions(pens,small)
  const pond=scaled.find(p=>p.label==='园区池塘水面')!,full=added.find(p=>p.label==='园区池塘水面')!
  expect(pond.x).toBeCloseTo(100+full.x!*.5);expect(pond.y).toBeCloseTo(80+full.y!*.5)
  expect(pond.width).toBeCloseTo(full.width!*.5);expect(pond.height).toBeCloseTo(full.height!*.5)
  const rotated=softwareParkEffectAdditions(pens,{...small,rotate:90,flipX:true})
  expect(rotated.find(p=>p.studioLight==='windows')).toMatchObject({rotate:90,flipX:true,width:960,height:540})
  const partial=[...pens,added.find(p=>p.studioLight==='windows')!]
  const repaired=softwareParkEffectAdditions(partial,background)
  expect(repaired.filter(p=>p.studioLight==='windows')).toHaveLength(0)
  const on=repaired.find(p=>p.label==='开启楼宇灯')!
  expect(on.studioEvents?.some(e=>e.targetId===partial.at(-1)!.id)).toBe(true)
})

test('单独导入精确的原图会补上效果，其他自定义图片保持原样',async()=>{
  const saved=customProject(),p=saved.pages[0]!,source=p.data.pens[0] as StudioPen
  const uri='data:image/jpeg;base64,'+(await readFile('public/scene-backgrounds/v3/software_park.jpg')).toString('base64')
  source.image=uri;delete source.studioBackground;p.data.pens=[source]
  const imported=parseProject(JSON.stringify(saved)),pens=imported.pages[0]!.data.pens as StudioPen[]
  expect(pens[0]!.studioBackground).toBe('software_park')
  expect(pens.filter(p=>p.studioAnimation?.kind==='water')).toHaveLength(3)
  expect(pens.filter(p=>p.studioLight)).toHaveLength(2)
  expect(parseProject(JSON.stringify(imported)).pages[0]!.data.pens).toHaveLength(pens.length)
  source.image='data:image/jpeg;base64,'+(await readFile('public/scene-backgrounds/v3/smart_campus.jpg')).toString('base64')
  expect(parseProject(JSON.stringify(saved)).pages[0]!.data.pens).toHaveLength(1)
  expect(isSoftwareParkBackground(source)).toBe(false)
})

test('当前页可一键补水景和灯光、撤销重做，开灯比关灯明显变亮，保存重开可用',async({page})=>{
  const saved=customProject()
  await page.addInitScript(json=>{if(!localStorage.getItem('xutu-studio.project.v1'))localStorage.setItem('xutu-studio.project.v1',json)},JSON.stringify(saved))
  await page.goto('/')
  await page.getByRole('button',{name:'场景面板',exact:true}).click()
  const apply=page.getByRole('button',{name:'应用水景和灯光到当前页',exact:true})
  await expect(apply).toBeVisible();await apply.click()
  const waterCount=()=>page.evaluate(()=>(window as any).meta2d?.store.data.pens.filter((p:any)=>p.studioAnimation?.kind==='water').length ?? 0)
  await expect.poll(waterCount).toBe(3)
  await page.getByRole('button',{name:'撤销',exact:true}).click();await expect.poll(waterCount).toBe(0)
  await page.getByRole('button',{name:'重做',exact:true}).click();await expect.poll(waterCount).toBe(3)
  const count=await page.evaluate(()=>(window as any).meta2d.store.data.pens.length)
  await apply.click();expect(await page.evaluate(()=>(window as any).meta2d.store.data.pens.length)).toBe(count)
  expect(await page.evaluate(()=>(window as any).meta2d.findOne('custom-note').text)).toBe('保留园区现有配置')
  await page.getByRole('button',{name:'预览',exact:true}).click()
  await expect.poll(()=>page.evaluate(()=>(window as any).meta2d.store.data.pens[0].calculative?.img?.naturalWidth)).toBe(1920)
  await page.getByRole('button',{name:'停止水景',exact:true}).click()
  const brightness=()=>page.evaluate(()=>{
    const m=(window as any).meta2d,r=m.store.data.pens[0].calculative.worldRect,dpi=m.store.dpiRatio||1,scale=r.width/1920
    const ctx=document.querySelector<HTMLCanvasElement>('.studio-paint-run')!.getContext('2d')!
    const data=ctx.getImageData(Math.round((r.x+740*scale+m.store.data.x)*dpi),Math.round((r.y+285*scale+m.store.data.y)*dpi),Math.max(1,Math.round(35*scale*dpi)),Math.max(1,Math.round(55*scale*dpi))).data
    let total=0;for(let i=0;i<data.length;i+=4)total+=data[i]!*.2126+data[i+1]!*.7152+data[i+2]!*.0722
    return total/(data.length/4)
  })
  await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
  const off=await brightness()
  await page.getByRole('button',{name:'开启楼宇灯',exact:true}).click()
  await expect.poll(brightness).toBeGreaterThan(off+8)
  await page.getByRole('button',{name:'关闭楼宇灯',exact:true}).click()
  await expect.poll(async()=>Math.abs(await brightness()-off)).toBeLessThan(1)
  await page.getByRole('button',{name:'返回编辑',exact:true}).click()
  await page.getByRole('button',{name:'保存',exact:true}).click();await page.reload()
  await expect.poll(waterCount).toBe(3)
})
