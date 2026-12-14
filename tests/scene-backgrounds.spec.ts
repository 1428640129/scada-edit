import { test, expect } from './fixtures'
import { readFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
import { sceneBackgroundAssetVersion, sceneBackgrounds, sceneBackgroundSource } from '../src/core/scene-background-catalog'
import { createBackgroundScenePage } from '../src/core/scene-backgrounds'
import { parseProject } from '../src/core/project'

function jpegDimensions(bytes: Buffer) {
  let cursor = 2
  while (cursor < bytes.length) {
    if (bytes[cursor++] !== 0xff) continue
    const marker = bytes[cursor++]!
    if ([0xc0, 0xc1, 0xc2].includes(marker)) return [bytes.readUInt16BE(cursor + 5), bytes.readUInt16BE(cursor + 3)]
    cursor += bytes.readUInt16BE(cursor)
  }
  throw new Error('JPEG 未找到尺寸信息')
}

test('十张场景底图完整保留16:9，缩略图可用，发布包资源不超过上传限制', async () => {
  expect(sceneBackgrounds).toHaveLength(10)
  expect(new Set(sceneBackgrounds.map(s => s.id)).size).toBe(10)
  for (const scene of sceneBackgrounds) {
    const full = await readFile(path.resolve(`public/scene-backgrounds/${sceneBackgroundAssetVersion}/${scene.id}.jpg`))
    const thumb = await readFile(path.resolve(`public/scene-backgrounds/${sceneBackgroundAssetVersion}/thumbnails/${scene.id}.jpg`))
    expect(jpegDimensions(full), scene.name).toEqual([1920, 1080])
    expect(jpegDimensions(thumb), scene.name).toEqual([480, 270])
    expect(full.length).toBeLessThan(2 * 1024 * 1024)
  }
})

test('场景保存仅存底图标识，重开按当前部署地址恢复，十页不会塞满本地存储', () => {
  const pages = sceneBackgrounds.map(createBackgroundScenePage)
  const ids = pages.flatMap(page => [page.id, ...page.data.pens.map(pen => pen.id)])
  expect(new Set(ids).size).toBe(ids.length)
  const project = { schema: 'xutu-studio', version: 1, id: 'background-project', name: '常用场景', activePageId: pages[0]!.id, pages }
  for (const page of pages) {
    expect(page.data.width).toBe(1920); expect(page.data.height).toBe(1080)
    expect(page.settings).toMatchObject({ theme: 'light', followAppearance: false, previewFit: 'contain', publishedFit: 'contain' })
    expect(page.data.pens[0]).toMatchObject({ x: 0, y: 0, width: 1920, height: 1080, imageRatio: false, locked: 1 })
    page.data.pens[0]!.image = 'http://old-editor.invalid:8891/old-image.jpg'
  }
  const json = JSON.stringify(project)
  // Includes the off-state glazing mask as well as the AHU sprite and on-state
  // emission maps. Large plates remain referenced, keeping ten pages compact.
  expect(json.length).toBeLessThan(300_000)
  const parsed = parseProject(json)
  parsed.pages.forEach((page, index) => expect(page.data.pens[0]!.image).toBe(sceneBackgroundSource(sceneBackgrounds[index]!)))
  const invalid = structuredClone(project)
  ;(invalid.pages[0]!.data.pens[0] as any).studioBackground = '../unknown'
  expect(() => parseProject(JSON.stringify(invalid))).toThrow('场景底图类型不支持')
})

test('旧版动态冷站底图升级为无盆栽版本，用户自定义图片保持不变', async () => {
  const page = createBackgroundScenePage(sceneBackgrounds[3]!)
  const background = page.data.pens[0] as any
  delete background.studioBackground
  background.label = '冷站底图'
  background.image = 'data:image/jpeg;base64,' + (await readFile(path.resolve('tests/fixtures/legacy-chiller-background.jpg'))).toString('base64')
  const project = { schema: 'xutu-studio', version: 1, id: 'legacy-chiller', name: '旧冷站', activePageId: page.id, pages: [page] }
  const migrated = parseProject(JSON.stringify(project)).pages[0]!.data.pens[0] as any
  expect(migrated.studioBackground).toBe('chiller_plant')
  expect(migrated.image).toBe(sceneBackgroundSource(sceneBackgrounds[3]!))
  const customized = 'data:image/jpeg;base64,' + (await readFile(path.resolve(`public/scene-backgrounds/${sceneBackgroundAssetVersion}/chiller_plant.jpg`))).toString('base64')
  background.image = customized
  const unchanged = parseProject(JSON.stringify(project)).pages[0]!.data.pens[0] as any
  expect(unchanged.studioBackground).toBeUndefined()
  expect(unchanged.image).toBe(customized)
})

test('场景面板十张底图可搜索筛选、逐张新建、加控件、保存重开与预览', async ({ page }) => {
  test.setTimeout(120_000)
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await page.addInitScript(() => localStorage.setItem('xutu-studio.inspector-layout.v2', '{"mode":"docked"}'))
  await page.goto('/')
  await page.getByRole('button', { name: '场景面板', exact: true }).click()
  await expect(page.getByRole('button', { name: '常用底图', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.scene-background-card')).toHaveCount(10)
  await page.locator('.scene-filters').getByRole('button', { name: '机电工程', exact: true }).click()
  await expect(page.locator('.scene-background-card')).toHaveCount(5)
  const search = page.getByRole('textbox', { name: '搜索场景', exact: true })
  await search.fill('消防')
  await expect(page.locator('.scene-background-card')).toHaveCount(1)
  await search.fill('没有的场景')
  await expect(page.locator('.scene-library')).toContainText('没有匹配的场景')
  await search.fill('')
  await page.locator('.scene-filters').getByRole('button', { name: '全部', exact: true }).click()
  const resultDir = path.resolve('output/common-scene-backgrounds-editor')
  await mkdir(resultDir, { recursive: true })
  for (const scene of sceneBackgrounds) {
    const card = page.getByRole('button', { name: '使用场景 ' + scene.name, exact: true })
    await card.scrollIntoViewIfNeeded()
    await expect.poll(() => card.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(480)
    await card.click()
    await expect(page.locator('.page-tabs button.active')).toContainText(scene.name)
    await expect.poll(() => page.evaluate(id => {
      const m = (window as any).meta2d
      const pen = m?.store.data.pens.find((p: any) => p.studioBackground === id)
      return [pen?.calculative?.img?.naturalWidth, pen?.calculative?.img?.naturalHeight]
    }, scene.id)).toEqual([1920, 1080])
    expect(await page.evaluate(() => {
      const m = (window as any).meta2d, data = m.store.data
      return { width: data.width, height: data.height, grid: data.grid, locked: data.pens[0].locked, titleEditable: !data.pens[1].locked }
    })).toEqual({ width: 1920, height: 1080, grid: false, locked: 1, titleEditable: true })
    if (scene.id === 'chiller_plant') await page.getByTestId('meta2d-canvas').screenshot({ path: path.join(resultDir, '冷站场景-编辑.png') })
  }
  const photoPixels = () => page.evaluate(() => {
    const m = (window as any).meta2d, r = m.store.data.pens[0].calculative.worldRect, dpi = m.store.dpiRatio || 1
    const ctx = document.querySelector<HTMLCanvasElement>('.studio-paint-run')!.getContext('2d')!
    return [[.2, .5], [.4, .7], [.5, .35]].map(([x, y]) => Array.from(ctx.getImageData(
      Math.round((r.x + r.width * x! + m.store.data.x) * dpi), Math.round((r.y + r.height * y! + m.store.data.y) * dpi), 1, 1).data))
  })
  // Decoding the last plate schedules a paint; wait for that paint before comparing theme changes.
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  const originalPixels = await photoPixels()
  await page.getByRole('button', { name: /切换到.*模式/ }).click()
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  const switchedPixels = await photoPixels()
  // Fractional canvas placement may change interpolation by one RGB level after the UI reflows.
  switchedPixels.forEach((pixel, i) => pixel.forEach((channel, c) => expect(Math.abs(channel - originalPixels[i]![c]!)).toBeLessThanOrEqual(3)))
  expect(await page.evaluate(() => ({ background: (window as any).meta2d.store.data.background,
    title: (window as any).meta2d.store.data.pens[1].textColor }))).toEqual({ background: '#dce4ef', title: '#2d4760' })
  // Add a normal widget on the reserved right side and persist a customized title.
  await page.evaluate(() => {
    const m = (window as any).meta2d, title = m.store.data.pens.find((p: any) => p.label === '场景标题')
    m.setValue({ id: title.id, text: '消防泵房运行监控' }, { history: true, doEvent: true }); m.render()
  })
  await page.getByRole('button', { name: '组件面板', exact: true }).click()
  // A real standard button can be placed over a photographic scene.
  await page.getByRole('button', { name: '添加按钮', exact: true }).click()
  await page.getByRole('button', { name: '保存', exact: true }).click()
  const saved = await page.evaluate(() => {
    const p = JSON.parse(localStorage.getItem('xutu-studio.project.v1')!)
    return { count: p.pages.filter((p: any) => p.data.pens.some((pen: any) => pen.studioBackground)).length,
      length: localStorage.getItem('xutu-studio.project.v1')!.length }
  })
  expect(saved.count).toBe(10); expect(saved.length).toBeLessThan(350_000)
  await page.reload()
  await expect.poll(() => page.evaluate(() => (window as any).meta2d?.store.data.pens[0]?.calculative?.img?.naturalWidth)).toBe(1920)
  expect(await page.evaluate(() => (window as any).meta2d.store.data.pens.find((p: any) => p.label === '场景标题')?.text)).toBe('消防泵房运行监控')
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect(page.locator('[data-widget-kind="button"]')).toBeVisible()
  await page.getByTestId('meta2d-canvas').screenshot({ path: path.join(resultDir, '消防泵房-运行预览.png') })
  expect(errors).toEqual([])
})

test('独立发布页从当前部署加载底图，不依赖编辑器旧域名', async ({ page }) => {
  const scene = createBackgroundScenePage(sceneBackgrounds[8]!)
  scene.data.pens[0]!.image = 'http://old-editor.invalid:8891/scene-backgrounds/v1/data_center.jpg'
  const projectId = '2026128374223949826', pageId = '2026128374223949881'
  const row = {
    projectId, projectPageId: pageId, projectPageName: scene.name, parentId: '-1', orderNum: 1, type: '2', deployStatus: '1',
    componentInfo: JSON.stringify({ schema: 'xutu-studio', version: 1, id: 'published-background', name: scene.name, projectId, activePageId: scene.id, pages: [{ ...scene, projectPageId: pageId }] }),
  }
  const oldHostRequests: string[] = []
  page.on('request', request => { if (request.url().includes('old-editor.invalid')) oldHostRequests.push(request.url()) })
  await page.route('**/api/**', route => {
    const pathname = new URL(route.request().url()).pathname.replace('/api', '')
    if (pathname === '/scada/' + projectId) return route.fulfill({ json: { code: 200, data: { projectId, projectName: scene.name, projectPageId: pageId } } })
    if (pathname === '/projectPage/getProjectPageTree') return route.fulfill({ json: { code: 200, data: [row] } })
    if (pathname === '/projectPage/' + pageId) return route.fulfill({ json: { code: 200, data: row } })
    return route.fallback()
  })
  await page.goto('/preview?projectId=' + projectId + '&projectPageId=' + pageId)
  await expect(page.getByTestId('published-runtime')).toBeVisible()
  await expect.poll(() => page.evaluate(() => {
    const p = (window as any).meta2d?.store.data.pens[0]
    return [p?.calculative?.img?.naturalWidth, p?.calculative?.img?.naturalHeight]
  })).toEqual([1920, 1080])
  expect(oldHostRequests).toEqual([])
})
