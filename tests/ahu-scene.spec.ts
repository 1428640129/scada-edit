import { test, expect, type Page } from './fixtures'
import { createBackgroundScenePage } from '../src/core/scene-backgrounds'
import { findSceneBackground } from '../src/core/scene-background-catalog'
import { parseProject } from '../src/core/project'
import type { StudioPen } from '../src/core/types'
import { processAnimationSymbols } from '../src/core/process-presets'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

const scene = () => createBackgroundScenePage(findSceneBackground('ahu_fresh_air')!)
const project = () => {
  const p = scene()
  return { schema: 'xutu-studio', version: 1, id: 'ahu-demo', name: '新风机房', activePageId: p.id, pages: [p] }
}
async function fanPixels(page: Page, rim = false) {
  return page.evaluate(rim => {
    const m = (window as any).meta2d, p = m.store.data.pens.find((p: any) => p.label === '新风机离心叶轮')
    const r = p.calculative.worldRect, dpi = m.store.dpiRatio || 1
    const ctx = document.querySelector<HTMLCanvasElement>('.studio-paint-run')!.getContext('2d')!
    const pad = rim ? 5 : 0
    const left = Math.round((r.x + m.store.data.x) * dpi), top = Math.round((r.y + m.store.data.y) * dpi)
    const width = Math.max(1, Math.round(r.width * dpi)), height = Math.max(1, Math.round(r.height * dpi))
    let hash = 2166136261
    const rimPixels: number[] = []
    const pixels = ctx.getImageData(left - pad, top - pad, width + pad * 2, height + pad * 2).data
    for (let y = 0; y < height + pad * 2; y++) for (let x = 0; x < width + pad * 2; x++) {
      // Ignore the two-pixel antialiasing fringe of the rotating ellipse when checking its fixed rim.
      if (rim && x >= pad - 2 && x < width + pad + 2 && y >= pad - 2 && y < height + pad + 2) continue
      const offset = (y * (width + pad * 2) + x) * 4
      for (let c = 0; c < 4; c++) {
        hash = Math.imul(hash ^ pixels[offset + c]!, 16777619)
        if (rim) rimPixels.push(pixels[offset + c]!)
      }
    }
    return rim ? rimPixels : hash >>> 0
  }, rim)
}
const status = (page: Page) => page.evaluate(() => (window as any).meta2d.store.data.pens.find((p: any) => p.label === '新风机运行状态').text)

test('新风机房默认停机，独立离心叶轮和启停事件完整，旧版基础场景仅升级一次', async () => {
  const p = scene(), pens = p.data.pens as StudioPen[]
  expect([p.data.width, p.data.height]).toEqual([1920, 1080])
  const fan = pens.find(p => p.label === '新风机离心叶轮')!
  expect(fan.studioAnimation).toMatchObject({ kind: 'fan', autoPlay: false, startup: 1600, duration: 1700 })
  expect(fan.image).toBe(processAnimationSymbols[0]!.pen.image)
  expect(pens.find(p => p.label === '新风机运行状态')!.text).toBe('已停止')
  expect(fan.width).toBeGreaterThan(30); expect(fan.height).toBeGreaterThan(25)
  const ids = new Set(pens.map(p => p.id))
  for (const pen of pens) for (const event of pen.studioEvents ?? []) expect(ids.has(event.targetId)).toBe(true)
  const saved = project()
  saved.pages[0]!.data.pens = saved.pages[0]!.data.pens.slice(0, 3)
  saved.pages[0]!.data.pens[1]!.text = '自定义新风机房标题'
  const upgraded = parseProject(JSON.stringify(saved))
  expect(upgraded.pages[0]!.data.pens.filter(p => (p as StudioPen).studioAnimation?.kind === 'fan')).toHaveLength(1)
  expect(upgraded.pages[0]!.data.pens[1]!.text).toBe('自定义新风机房标题')
  const reopened = parseProject(JSON.stringify(upgraded))
  expect(reopened.pages[0]!.data.pens).toHaveLength(upgraded.pages[0]!.data.pens.length)
  const customized = project()
  customized.pages[0]!.data.pens = [...customized.pages[0]!.data.pens.slice(0, 3), { id: 'custom', name: 'text', text: '已有自定义控件' }]
  expect(parseProject(JSON.stringify(customized)).pages[0]!.data.pens).toHaveLength(4)
  await mkdir(path.resolve('output/ahu-fan-start-stop-v1'), { recursive: true })
  await writeFile(path.resolve('output/ahu-fan-start-stop-v1/新风机房可导入项目.json'), JSON.stringify(project(), null, 2))
})

test('场景入口可创建纯设备新风机房，默认不转，启动后叶轮旋转且外壳不动，停止保存重开正常', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message))
  await page.goto('/')
  await page.getByRole('button', { name: '场景面板', exact: true }).click()
  await page.getByRole('textbox', { name: '搜索场景' }).fill('新风')
  const card = page.getByRole('button', { name: '使用场景 空调新风机房', exact: true })
  await expect(card).toContainText('风机启停')
  await card.click()
  await expect.poll(() => page.evaluate(() => {
    const p = (window as any).meta2d?.store.data.pens.find((p: any) => p.label === '新风机离心叶轮')
    return p?.calculative?.img?.naturalWidth
  })).toBe(256)
  const resultDir = path.resolve('output/ahu-fan-start-stop-v1')
  await mkdir(resultDir, { recursive: true })
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect.poll(() => page.evaluate(() => (window as any).meta2d?.store.data.pens[0]?.calculative?.img?.naturalWidth)).toBe(1920)
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  expect(await status(page)).toBe('已停止')
  const initial = await fanPixels(page), rim = await fanPixels(page, true)
  await page.waitForTimeout(180); expect(await fanPixels(page)).toBe(initial)
  await page.getByTestId('meta2d-canvas').screenshot({ path: path.join(resultDir, '新风机房-停止预览.png') })
  await page.getByRole('button', { name: '启动新风机', exact: true }).click()
  await expect.poll(() => status(page)).toBe('运行中')
  await expect.poll(() => fanPixels(page), { intervals: [150] }).not.toBe(initial)
  const currentRim = await fanPixels(page, true) as number[]
  expect(currentRim.length).toBe((rim as number[]).length)
  // Bound interpolation error while checking the stationary housing independently of the rotating pixels.
  const rimError = currentRim.map((value, i) => Math.abs(value - (rim as number[])[i]!))
  expect(rimError.reduce((sum, value) => sum + value, 0) / rimError.length).toBeLessThan(2)
  expect(Math.max(...rimError)).toBeLessThanOrEqual(12)
  await page.getByTestId('meta2d-canvas').screenshot({ path: path.join(resultDir, '新风机房-运行预览.png') })
  await page.getByRole('button', { name: '停止新风机', exact: true }).click()
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  await expect.poll(() => status(page)).toBe('已停止')
  const stopped = await fanPixels(page); await page.waitForTimeout(180)
  expect(await fanPixels(page)).toBe(stopped)
  await page.getByRole('button', { name: '返回编辑', exact: true }).click()
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.reload()
  await expect.poll(() => page.evaluate(() => (window as any).meta2d?.store.data.pens.find((p: any) => p.label === '新风机离心叶轮')?.studioAnimation?.autoPlay)).toBe(false)
  await page.getByRole('button', { name: '组件面板', exact: true }).click()
  await expect(page.getByRole('button', { name: '添加新风机叶轮', exact: true })).toBeVisible()
  expect(errors).toEqual([])
})

test('独立发布页的新风机启动和停止效果可用', async ({ page }) => {
  const p = scene(), projectId = '2026128374223949826', pageId = '2026128374223949881'
  const row = { projectId, projectPageId: pageId, projectPageName: p.name, parentId: '-1', orderNum: 1, type: '2', deployStatus: '1',
    componentInfo: JSON.stringify({ ...project(), projectId, activePageId: p.id, pages: [{ ...p, projectPageId: pageId }] }) }
  await page.route('**/api/**', route => {
    const pathname = new URL(route.request().url()).pathname.replace('/api', '')
    if (pathname === '/scada/' + projectId) return route.fulfill({ json: { code: 200, data: { projectId, projectName: p.name, projectPageId: pageId } } })
    if (pathname === '/projectPage/getProjectPageTree') return route.fulfill({ json: { code: 200, data: [row] } })
    if (pathname === '/projectPage/' + pageId) return route.fulfill({ json: { code: 200, data: row } })
    return route.fallback()
  })
  await page.goto('/preview?projectId=' + projectId + '&projectPageId=' + pageId)
  await expect(page.getByTestId('published-runtime')).toBeVisible()
  await expect.poll(() => page.evaluate(() => (window as any).meta2d?.store.data.pens.find((p: any) => p.label === '新风机离心叶轮')?.calculative?.img?.naturalWidth)).toBe(256)
  await expect.poll(() => page.evaluate(() => (window as any).meta2d?.store.data.pens[0]?.calculative?.img?.naturalWidth)).toBe(1920)
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  const stopped = await fanPixels(page)
  await page.getByRole('button', { name: '启动新风机', exact: true }).click()
  await expect.poll(() => status(page)).toBe('运行中')
  await expect.poll(() => fanPixels(page), { intervals: [150] }).not.toBe(stopped)
  await page.getByRole('button', { name: '停止新风机', exact: true }).click()
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  expect(await status(page)).toBe('已停止')
  const final = await fanPixels(page); await page.waitForTimeout(180)
  expect(await fanPixels(page)).toBe(final)
})
