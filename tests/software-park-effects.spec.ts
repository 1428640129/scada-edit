import { test, expect, type Page } from './fixtures'
import { createBackgroundScenePage } from '../src/core/scene-backgrounds'
import { findSceneBackground } from '../src/core/scene-background-catalog'
import { parseProject } from '../src/core/project'
import { parseAnimation } from '../src/core/behaviors'
import { bindingPatch } from '../src/core/point-protocol'
import type { StudioPen } from '../src/core/types'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

const scene = () => createBackgroundScenePage(findSceneBackground('software_park')!)
const project = () => { const p = scene(); return { schema: 'xutu-studio', version: 1, id: 'park-demo', name: '软件园水景与灯光', activePageId: p.id, pages: [p] } }
const directory = path.resolve('output/software-park-effects-v1')
const painted = (page: Page) => page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
async function pixels(page: Page, area: number[]) {
  return page.evaluate(([x,y,w,h]) => {
    const m = (window as any).meta2d, r = m.store.data.pens[0].calculative.worldRect, dpi = m.store.dpiRatio || 1
    const scale = r.width / 1920, ctx = document.querySelector<HTMLCanvasElement>('.studio-paint-run')!.getContext('2d')!
    return Array.from(ctx.getImageData(Math.round((r.x + x! * scale + m.store.data.x)*dpi), Math.round((r.y + y! * scale + m.store.data.y)*dpi), Math.max(1, Math.round(w! * scale * dpi)), Math.max(1, Math.round(h! * scale * dpi))).data)
  }, area)
}
async function hash(page: Page, area: number[]) {
  let result = 2166136261
  for (const byte of await pixels(page, area)) result = Math.imul(result ^ byte, 16777619)
  return result >>> 0
}
const lightState = (page: Page) => page.evaluate(() => (window as any).meta2d.store.data.pens.filter((p: any) => p.studioLight).map((p: any) => p.visible))
const ready = async (page: Page) => {
  await expect.poll(() => page.evaluate(() => (window as any).meta2d?.store.data.pens[0]?.calculative?.img?.naturalWidth)).toBe(1920)
  await painted(page)
}

test('水景与照明图层可保存解析，灯光支持点位开关，旧基础场景只升级一次', async () => {
  const p = scene(), pens = p.data.pens as StudioPen[]
  expect([p.data.width,p.data.height]).toEqual([1920,1080])
  expect(pens.filter(p => p.studioAnimation?.kind === 'water')).toHaveLength(3)
  expect(pens.filter(p => p.studioLight)).toHaveLength(2)
  expect(pens.filter(p => p.studioLight).every(p => p.visible === false)).toBe(true)
  const ids = new Set(pens.map(p => p.id)); expect(ids.size).toBe(pens.length)
  for (const pen of pens) for (const event of pen.studioEvents ?? []) expect(ids.has(event.targetId)).toBe(true)
  const initial = project(), json = JSON.stringify(initial)
  const parsed = parseProject(json)
  expect(JSON.stringify(parsed)).not.toContain('worldRect')
  expect(parsed.pages[0]!.data.pens.filter(p => (p as StudioPen).studioLight)).toHaveLength(2)
  const lamp = pens.find(p => p.studioLight)!
  lamp.binding = { pointId: 'lamp.running', mode: 'status', suffix: '' }
  for (const value of [1,true,'1','true',-1]) expect(bindingPatch(lamp,value)).toEqual({visible:true})
  for (const value of [0,false,'0','false',null,'']) expect(bindingPatch(lamp,value)).toEqual({visible:false})
  const water = pens.find(p => p.studioAnimation?.kind === 'water')!
  water.studioAnimation!.followBinding = true; water.binding = lamp.binding
  expect(bindingPatch(water,1)).toEqual({})
  expect(() => parseAnimation({ ...water.studioAnimation, waterMode: 'unknown' })).toThrow('水景动画模式不支持')
  const invalid = structuredClone(initial)
  ;(invalid.pages[0]!.data.pens.find(p => (p as StudioPen).studioLight) as any).studioLight = 'unknown'
  expect(() => parseProject(JSON.stringify(invalid))).toThrow('灯光图层配置不支持')
  const old = project(); old.pages[0]!.data.pens = old.pages[0]!.data.pens.slice(0,3); old.pages[0]!.data.pens[1]!.text = '原有标题'
  const upgraded = parseProject(JSON.stringify(old))
  expect(upgraded.pages[0]!.data.pens).toHaveLength(pens.length)
  expect(upgraded.pages[0]!.data.pens[1]!.text).toBe('原有标题')
  expect(parseProject(JSON.stringify(upgraded)).pages[0]!.data.pens).toHaveLength(pens.length)
  old.pages[0]!.data.pens.push({id:'custom',name:'text',text:'自定义'})
  expect(parseProject(JSON.stringify(old)).pages[0]!.data.pens).toHaveLength(4)
  await mkdir(directory,{recursive:true}); await writeFile(path.join(directory,'软件园水景灯光可导入项目.json'),JSON.stringify(initial,null,2))
})

test('场景入口水面和两层叠水会流动，水岸静止，窗灯步道灯独立开关且退出预览恢复', async ({page}) => {
  const errors: string[] = []; page.on('pageerror',e => errors.push(e.message))
  await page.goto('/')
  await page.getByRole('button',{name:'场景面板',exact:true}).click()
  const card = page.getByRole('button',{name:'使用场景 软件园区总览',exact:true})
  await expect(card).toContainText('水景 / 灯光'); await card.click()
  await page.getByRole('button',{name:'预览',exact:true}).click(); await ready(page)
  const pond = [630,718,60,35], fall = [725,681,20,12], upper = [747,655,18,5], bank = [610,680,40,20]
  const a = await hash(page,pond), b = await hash(page,fall), c = await hash(page,upper), shore = await pixels(page,bank)
  await expect.poll(() => hash(page,pond),{intervals:[150]}).not.toBe(a)
  await expect.poll(() => hash(page,fall),{intervals:[150]}).not.toBe(b)
  await expect.poll(() => hash(page,upper),{intervals:[150]}).not.toBe(c)
  const shore2 = await pixels(page,bank)
  const bankError = shore2.map((value,i) => Math.abs(value-shore[i]!))
  expect(bankError.reduce((sum,value) => sum+value,0)/bankError.length).toBeLessThan(1)
  expect(Math.max(...bankError)).toBeLessThanOrEqual(12)
  await page.getByRole('button',{name:'停止水景',exact:true}).click(); await painted(page)
  const stopped = await hash(page,pond); await page.waitForTimeout(180); expect(await hash(page,pond)).toBe(stopped)
  await expect.poll(() => lightState(page)).toEqual([false,false])
  const darkWindows = await hash(page,[736,285,40,65]), darkPath = await hash(page,[603,875,24,16])
  await mkdir(directory,{recursive:true})
  await page.getByTestId('meta2d-canvas').screenshot({path:path.join(directory,'软件园-关灯预览.png')})
  await page.getByRole('button',{name:'开启楼宇灯',exact:true}).click(); await painted(page)
  await expect.poll(() => lightState(page)).toEqual([true,false])
  await expect.poll(() => hash(page,[736,285,40,65])).not.toBe(darkWindows)
  expect(await hash(page,[603,875,24,16])).toBe(darkPath)
  await page.getByRole('button',{name:'开启步道灯',exact:true}).click(); await painted(page)
  await expect.poll(() => lightState(page)).toEqual([true,true])
  await expect.poll(() => hash(page,[603,875,24,16])).not.toBe(darkPath)
  expect(await hash(page,pond)).toBe(stopped)
  await page.getByRole('button',{name:'启动水景',exact:true}).click()
  await expect.poll(() => hash(page,pond),{intervals:[150]}).not.toBe(stopped)
  await page.getByTestId('meta2d-canvas').screenshot({path:path.join(directory,'软件园-开灯预览.png')})
  await page.getByRole('button',{name:'关闭楼宇灯',exact:true}).click(); await painted(page)
  await expect.poll(() => lightState(page)).toEqual([false,true])
  await page.getByRole('button',{name:'关闭步道灯',exact:true}).click(); await painted(page)
  await expect.poll(() => lightState(page)).toEqual([false,false])
  expect(await hash(page,[736,285,40,65])).toBe(darkWindows)
  await page.getByRole('button',{name:'开启楼宇灯',exact:true}).click()
  await page.getByRole('button',{name:'返回编辑',exact:true}).click()
  await expect.poll(() => lightState(page)).toEqual([false,false])
  await page.getByRole('button',{name:'保存',exact:true}).click(); await page.reload(); await ready(page)
  await expect.poll(() => lightState(page)).toEqual([false,false])
  expect(errors).toEqual([])
})

test('独立发布页水景启停与楼宇步道照明可用', async ({page}) => {
  const p = scene(), projectId = '2026128374223949826', pageId = '2026128374223949881'
  const row = {projectId, projectPageId:pageId, projectPageName:p.name, parentId:'-1',orderNum:1,type:'2',deployStatus:'1',componentInfo:JSON.stringify({...project(),projectId,activePageId:p.id,pages:[{...p,projectPageId:pageId}]})}
  await page.route('**/api/**',route => {
    const pathname = new URL(route.request().url()).pathname.replace('/api','')
    if(pathname === '/scada/'+projectId) return route.fulfill({json:{code:200,data:{projectId,projectName:p.name,projectPageId:pageId}}})
    if(pathname === '/projectPage/getProjectPageTree') return route.fulfill({json:{code:200,data:[row]}})
    if(pathname === '/projectPage/'+pageId) return route.fulfill({json:{code:200,data:row}})
    return route.fallback()
  })
  await page.goto('/preview?projectId='+projectId+'&projectPageId='+pageId)
  await expect(page.getByTestId('published-runtime')).toBeVisible(); await ready(page)
  const moving = await hash(page,[630,718,60,35])
  await expect.poll(() => hash(page,[630,718,60,35]),{intervals:[150]}).not.toBe(moving)
  await page.getByRole('button',{name:'停止水景',exact:true}).click(); await painted(page)
  const stopped = await hash(page,[630,718,60,35]); await page.waitForTimeout(180); expect(await hash(page,[630,718,60,35])).toBe(stopped)
  await page.getByRole('button',{name:'开启楼宇灯',exact:true}).click()
  await page.getByRole('button',{name:'开启步道灯',exact:true}).click()
  await expect.poll(() => lightState(page)).toEqual([true,true])
  await page.getByRole('button',{name:'关闭楼宇灯',exact:true}).click()
  await page.getByRole('button',{name:'关闭步道灯',exact:true}).click()
  await expect.poll(() => lightState(page)).toEqual([false,false])
})

test('运行点位可控制水景及各组灯光，贴图和水面不出现状态文字', async ({page}) => {
  const saved = project(), pens = saved.pages[0]!.data.pens as StudioPen[]
  for (const pen of pens) {
    if (!pen.studioLight && pen.studioAnimation?.kind !== 'water') continue
    pen.binding = { pointId: pen.studioLight === 'landscape' ? 'park.lights' : 'pump.running', mode: 'status', suffix: '', source: 'demo' }
    if (pen.studioAnimation) pen.studioAnimation.followBinding = true
  }
  await page.addInitScript(json => localStorage.setItem('xutu-studio.project.v1',json),JSON.stringify(saved))
  await page.goto('/')
  await page.evaluate(async () => {
    const {mockPoints} = await import('/src/core/data-source.ts' as string)
    mockPoints.push({id:'park.lights',name:'步道灯',value:false,unit:''})
  })
  await page.getByRole('button',{name:'预览',exact:true}).click(); await ready(page)
  await expect.poll(() => lightState(page)).toEqual([true,false])
  const initial = await hash(page,[630,718,60,35])
  await expect.poll(() => hash(page,[630,718,60,35]),{intervals:[150]}).not.toBe(initial)
  await page.evaluate(async () => {
    const {mockPoints} = await import('/src/core/data-source.ts' as string)
    mockPoints.find((p:any) => p.id === 'pump.running').value = false
    mockPoints.find((p:any) => p.id === 'park.lights').value = true
  })
  await expect.poll(() => lightState(page),{timeout:5000}).toEqual([false,true]); await painted(page)
  const stopped = await hash(page,[630,718,60,35]); await page.waitForTimeout(180); expect(await hash(page,[630,718,60,35])).toBe(stopped)
  expect(await page.evaluate(() => (window as any).meta2d.store.data.pens.filter((p:any) => p.studioLight || p.studioAnimation?.kind === 'water').map((p:any) => p.text || ''))).toEqual(['','','','',''])
  expect(await page.evaluate(() => (window as any).meta2d.store.data.pens.find((p:any) => p.label === '水景循环状态').text)).toBe('已停止')
  await page.evaluate(async () => {
    const {mockPoints} = await import('/src/core/data-source.ts' as string)
    mockPoints.find((p:any) => p.id === 'pump.running').value = true
    mockPoints.find((p:any) => p.id === 'park.lights').value = false
  })
  await expect.poll(() => lightState(page),{timeout:5000}).toEqual([true,false])
  await expect.poll(() => hash(page,[630,718,60,35]),{intervals:[150]}).not.toBe(stopped)
})
