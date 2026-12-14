import { test, expect, type Page } from './fixtures'
import { blankData } from '../src/core/demo'
import { defaultAnimation, parseAnimation } from '../src/core/behaviors'
import { processAnimationSymbols } from '../src/core/process-presets'
import { createChillerScenePage } from '../src/core/chiller-scene'
import { parseProject } from '../src/core/project'
import { bindingPatch } from '../src/core/point-protocol'
import type { StudioPen } from '../src/core/types'
import { findSceneBackground, sceneBackgroundSource } from '../src/core/scene-background-catalog'

const key = 'xutu-studio.project.v1'
const fan = (id = 'fan'): StudioPen => ({ ...structuredClone(processAnimationSymbols[0]!.pen), id, x: 360, y: 220, width: 180, height: 80 })
async function setup(page: Page, pens: StudioPen[] = [fan()]) {
  await page.addInitScript(({ key, json }) => {
    localStorage.setItem('xutu-studio.inspector-layout.v2', JSON.stringify({ mode: 'docked' }))
    if (!localStorage.getItem(key)) localStorage.setItem(key, json)
  }, { key, json: JSON.stringify({ schema: 'xutu-studio', version: 1, id: 'process', name: '工艺动画', activePageId: 'p1', pages: [{ id: 'p1', name: '测试画布', data: { ...blankData(), width: 1280, height: 720, pens } }] }) })
  await page.goto('/')
  await expect(page.locator('.meta2d-canvas canvas').first()).toBeVisible()
  await expect.poll(() => page.evaluate(() => !!(window as any).meta2d?.findOne('fan')?.calculative?.img?.naturalWidth)).toBe(true)
}
async function hash(page: Page, id = 'fan') {
  return page.evaluate(id => {
    const m = (window as any).meta2d, r = m.findOne(id).calculative.worldRect, ratio = m.store.dpiRatio || 1
    const canvas = document.querySelector<HTMLCanvasElement>('.studio-paint-run')!, ctx = canvas.getContext('2d')!
    const x = Math.max(0, Math.round((r.x + (m.store.data.x || 0)) * ratio)), y = Math.max(0, Math.round((r.y + (m.store.data.y || 0)) * ratio))
    const w = Math.max(1, Math.min(canvas.width - x, Math.round(r.width * ratio))), h = Math.max(1, Math.min(canvas.height - y, Math.round(r.height * ratio)))
    const pixels = ctx.getImageData(x, y, w, h).data
    let sum = 2166136261
    for (const value of pixels) sum = Math.imul(sum ^ value, 16777619)
    return sum >>> 0
  }, id)
}

test('原图冷站是独立可编辑的21个动画图层，保存解析后保留曲线与叶片配置', () => {
  const page = createChillerScenePage(), pens = page.data.pens as StudioPen[]
  expect(pens.filter(p => p.studioAnimation?.kind === 'fan')).toHaveLength(9)
  expect(pens.filter(p => p.studioAnimation?.kind === 'fluid')).toHaveLength(12)
  const parsed = parseProject(JSON.stringify({ schema: 'xutu-studio', version: 1, id: 'x', name: '冷站', activePageId: page.id, pages: [page] }))
  expect(parsed.pages[0]!.data.pens[0]!.image).toBe(sceneBackgroundSource(findSceneBackground('chiller_plant')!))
  expect(parsed.pages[0]!.data.pens.filter(p => (p as StudioPen).studioAnimation)).toHaveLength(21)
  expect((parsed.pages[0]!.data.pens.find(p => (p as StudioPen).studioAnimation?.kind === 'fluid') as StudioPen).anchors?.some(p => p.next)).toBe(true)
  expect(() => parseAnimation({ ...defaultAnimation, kind: 'fan', startup: -1 })).toThrow()
  expect(() => parseAnimation({ ...defaultAnimation, kind: 'fan', startup: 10001 })).toThrow()
})

test('叶片在固定椭圆内旋转，暂停恢复、停止重开与配置保存可用', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message))
  const fluid = { ...structuredClone(processAnimationSymbols[1]!.pen), id: 'fluid', x: 650, y: 200 }
  await setup(page, [fan(), fluid])
  await page.evaluate(() => { const m = (window as any).meta2d; m.active([m.findOne('fan')]); m.render() })
  await page.locator('.property-tabs .n-tabs-tab').filter({ hasText: '动画' }).click()
  await expect(page.getByRole('textbox', { name: '启动加速时间' })).toHaveValue('1.6')
  await page.getByRole('button', { name: '播放预览', exact: true }).click()
  const first = await hash(page)
  const firstWater = await hash(page, 'fluid')
  await expect.poll(() => hash(page), { intervals: [150] }).not.toBe(first)
  await expect.poll(() => hash(page, 'fluid'), { intervals: [150] }).not.toBe(firstWater)
  expect(await page.evaluate(() => (window as any).meta2d.findOne('fan').rotate)).toBe(8)
  await page.getByRole('button', { name: '暂停动画', exact: true }).click()
  const paused = await hash(page), pausedWater = await hash(page, 'fluid'); await page.waitForTimeout(180); expect(await hash(page)).toBe(paused); expect(await hash(page, 'fluid')).toBe(pausedWater)
  await page.getByRole('button', { name: '继续动画', exact: true }).click()
  await expect.poll(() => hash(page), { intervals: [120] }).not.toBe(paused)
  await page.getByRole('button', { name: '停止动画', exact: true }).click()
  const stopped = await hash(page); await page.waitForTimeout(180); expect(await hash(page)).toBe(stopped)
  await page.getByRole('button', { name: '返回编辑', exact: true }).click()
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.reload()
  await expect.poll(() => page.evaluate(() => (window as any).meta2d?.findOne('fan')?.studioAnimation?.kind)).toBe('fan')
  expect(await page.evaluate(() => (window as any).meta2d.findOne('fan').frames)).toBeUndefined()
  expect(errors).toEqual([])
})

test('运行点位可分别启停叶片，读值不会在叶片上绘制状态文字', async ({ page }) => {
  const rotor = fan(); rotor.studioAnimation = { ...rotor.studioAnimation!, followBinding: true }
  rotor.binding = { pointId: 'pump.running', mode: 'status', suffix: '' }
  expect(bindingPatch(rotor, true)).toEqual({})
  await setup(page, [rotor])
  await page.getByRole('button', { name: '预览', exact: true }).click()
  const first = await hash(page); await expect.poll(() => hash(page), { intervals: [150] }).not.toBe(first)
  await page.evaluate(async () => {
    const { mockPoints } = await import('/src/core/data-source.ts' as string)
    mockPoints.find((p: any) => p.id === 'pump.running').value = false
  })
  await page.waitForTimeout(1650)
  const stopped = await hash(page); await page.waitForTimeout(200); expect(await hash(page)).toBe(stopped)
  expect(await page.evaluate(() => (window as any).meta2d.findOne('fan').text || '')).toBe('')
  await page.evaluate(async () => {
    const { mockPoints } = await import('/src/core/data-source.ts' as string)
    mockPoints.find((p: any) => p.id === 'pump.running').value = true
  })
  await expect.poll(() => hash(page), { intervals: [150], timeout: 4000 }).not.toBe(stopped)
})

test('场景入口创建原图动态冷站，组件库提供叶片和水流，预览按钮可联动', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', error => errors.push(error.message))
  await setup(page)
  await page.getByRole('button', { name: '场景面板', exact: true }).click()
  await page.getByRole('button', { name: '使用场景 冷站水流与风扇', exact: true }).click()
  await expect.poll(() => page.evaluate(() => (window as any).meta2d.store.data.pens.filter((p: any) => p.studioAnimation?.kind === 'fan').length)).toBe(9)
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect(page.getByRole('button', { name: '停止冷站', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '停止冷站', exact: true }).click()
  await page.getByRole('button', { name: '启动冷站', exact: true }).click()
  await page.screenshot({ path: 'output/chiller-flow-fans-v2/编辑器冷站动态场景.png', fullPage: true })
  await page.getByRole('button', { name: '返回编辑', exact: true }).click()
  await page.getByRole('button', { name: '组件面板', exact: true }).click()
  await expect(page.getByRole('button', { name: '添加旋转叶片', exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: '添加柔和水流', exact: true })).toBeVisible()
  expect(errors).toEqual([])
})

test('GIF可以上传为我的素材并在画布中保持动态图片格式', async ({ page }) => {
  await setup(page)
  await page.getByRole('button', { name: '素材面板', exact: true }).click()
  await page.getByRole('button', { name: '我的素材', exact: true }).click()
  const gif = Buffer.from([
    ...Buffer.from('GIF89a'), 1, 0, 1, 0, 128, 0, 0, 255, 0, 0, 0, 255, 0,
    33, 255, 11, ...Buffer.from('NETSCAPE2.0'), 3, 1, 0, 0, 0,
    33, 249, 4, 0, 24, 0, 0, 0, 44, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 68, 1, 0,
    33, 249, 4, 0, 24, 0, 0, 0, 44, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 76, 1, 0, 59,
  ])
  await page.getByTestId('asset-input').setInputFiles({ name: '冷站运行.gif', mimeType: 'image/gif', buffer: gif })
  await page.getByRole('button', { name: '添加图片 冷站运行.gif', exact: true }).click()
  await expect(page.locator('.studio-gif-image')).toHaveCount(1)
  await page.getByRole('button', { name: '保存', exact: true }).click()
  const saved = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), key)
  expect(saved.assets[0].dataUrl).toMatch(/^data:image\/gif/)
  await page.reload()
  await expect(page.locator('.studio-gif-image')).toHaveCount(1)
})

test('发布运行页保留原图、叶片和水流，并可通过场景按钮启停', async ({ page }) => {
  const scene = createChillerScenePage(), projectId = '2026128374223949826', pageId = '2026128374223949881'
  const fanId = scene.data.pens.find(p => (p as StudioPen).studioAnimation?.kind === 'fan')!.id!
  const row = {
    projectId, projectPageId: pageId, projectPageName: scene.name, parentId: '-1', orderNum: 1, type: '2', deployStatus: '1',
    componentInfo: JSON.stringify({ schema: 'xutu-studio', version: 1, id: 'published-process', name: '冷站', projectId, activePageId: scene.id, pages: [{ ...scene, projectPageId: pageId }] }),
  }
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname.replace('/api', '')
    if (path === '/scada/' + projectId) return route.fulfill({ json: { code: 200, data: { projectId, projectName: '冷站', projectPageId: pageId } } })
    if (path === '/projectPage/getProjectPageTree') return route.fulfill({ json: { code: 200, data: [row] } })
    if (path === '/projectPage/' + pageId) return route.fulfill({ json: { code: 200, data: row } })
    return route.fallback()
  })
  await page.goto('/preview?projectId=' + projectId + '&projectPageId=' + pageId)
  await expect(page.getByTestId('published-runtime')).toBeVisible()
  await expect.poll(() => page.evaluate(id => !!(window as any).meta2d?.findOne(id)?.calculative?.img?.naturalWidth, fanId)).toBe(true)
  // The small rotor decodes before the plate; wait for both before reading pixels.
  await expect.poll(() => page.evaluate(() => (window as any).meta2d?.store.data.pens[0]?.calculative?.img?.naturalWidth)).toBe(1920)
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  const initial = await hash(page, fanId)
  await expect.poll(() => hash(page, fanId), { intervals: [150] }).not.toBe(initial)
  await page.getByRole('button', { name: '停止冷站', exact: true }).click()
  // Stopping resets the rotor; wait for the scheduled canvas paint before sampling its final pixels.
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  const stopped = await hash(page, fanId); await page.waitForTimeout(180); expect(await hash(page, fanId)).toBe(stopped)
  await page.getByRole('button', { name: '启动冷站', exact: true }).click()
  await expect.poll(() => hash(page, fanId), { intervals: [150] }).not.toBe(stopped)
})

test('锁定的PNG保持原色且不能方向键移动，保存重开和预览一致', async ({ page }) => {
  await setup(page)
  await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = c.height = 4
    const ctx = c.getContext('2d')!; ctx.fillStyle = '#2863b0'; ctx.fillRect(0, 0, 4, 4)
    const m = (window as any).meta2d
    await m.addPen({ id: 'locked-picture', name: 'rectangle', image: c.toDataURL(), imageRatio: false,
      x: 650, y: 330, width: 180, height: 100, lineWidth: 0, locked: 1 })
    m.render()
  })
  const pixel = () => page.evaluate(() => {
    const m = (window as any).meta2d, r = m?.findOne('locked-picture')?.calculative?.worldRect, ratio = m?.store.dpiRatio || 1
    const c = document.querySelector<HTMLCanvasElement>('.studio-paint-run')!
    if (!r || !c) return []
    return Array.from(c.getContext('2d')!.getImageData(Math.round((r.x + r.width / 2 + (m.store.data.x || 0)) * ratio), Math.round((r.y + r.height / 2 + (m.store.data.y || 0)) * ratio), 1, 1).data)
  })
  await expect.poll(pixel).toEqual([40, 99, 176, 255])
  const before = await page.evaluate(() => {
    const m = (window as any).meta2d, pen = m.findOne('locked-picture')
    m.active([pen]); m.canvas.externalElements.focus(); return pen.x
  })
  await page.keyboard.press('ArrowRight')
  expect(await page.evaluate(() => (window as any).meta2d.findOne('locked-picture').x)).toBe(before)
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.reload()
  await expect.poll(pixel).toEqual([40, 99, 176, 255])
  expect(await page.evaluate(() => (window as any).meta2d.findOne('locked-picture').locked)).toBe(1)
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect.poll(pixel).toEqual([40, 99, 176, 255])
  await page.getByRole('button', { name: '返回编辑', exact: true }).click()
  await expect.poll(pixel).toEqual([40, 99, 176, 255])
})

test('锁定的GIF在编辑态保持色彩并继续播放', async ({ page }) => {
  await setup(page)
  const bytes = Buffer.from([
    ...Buffer.from('GIF89a'), 1, 0, 1, 0, 128, 0, 0, 255, 0, 0, 0, 255, 0,
    33, 255, 11, ...Buffer.from('NETSCAPE2.0'), 3, 1, 0, 0, 0,
    33, 249, 4, 0, 24, 0, 0, 0, 44, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 68, 1, 0,
    33, 249, 4, 0, 24, 0, 0, 0, 44, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 76, 1, 0, 59,
  ])
  await page.evaluate(async image => {
    const m = (window as any).meta2d
    await m.addPen({ id: 'locked-gif', name: 'rectangle', image, x: 650, y: 330, width: 180, height: 100, lineWidth: 0, locked: 1 })
    m.render()
  }, 'data:image/gif;base64,' + bytes.toString('base64'))
  const image = page.locator('.studio-gif-image[data-pen-id="locked-gif"]')
  await expect(image).toBeVisible()
  await expect(image).toHaveCSS('filter', 'none')
  const color = async () => {
    const png = await image.screenshot()
    return page.evaluate(async bytes => {
      const bitmap = await createImageBitmap(new Blob([Uint8Array.from(bytes)], { type: 'image/png' }))
      const c = document.createElement('canvas'); c.width = bitmap.width; c.height = bitmap.height
      const ctx = c.getContext('2d')!; ctx.drawImage(bitmap, 0, 0); bitmap.close()
      const [r, g, b] = ctx.getImageData(Math.floor(c.width / 2), Math.floor(c.height / 2), 1, 1).data
      return Math.max(r!, g!, b!) - Math.min(r!, g!, b!) > 180 ? (r! > g! ? 'red' : 'green') : 'muted'
    }, Array.from(png))
  }
  await expect.poll(color, { intervals: [90] }).toBe('red')
  await expect.poll(color, { intervals: [90] }).toBe('green')
})
