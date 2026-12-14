import { test, expect } from './fixtures'
import { Box3, Group, Mesh, MeshStandardMaterial } from 'three'
import { createMatteChillerPlant, updateMatteChillerPlant } from '../src/core/matte-chiller-plant'
import { disposeModelGeometry } from '../src/core/industrial-model-geometry'
import { chillerParts, createModelSettings, parseModelSettings } from '../src/core/model-catalog'
import { createWidget } from '../src/core/widgets'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

test('冷站由真实网格组成，九个叶轮独立缓启停，供回水反向流动', () => {
  const root = createMatteChillerPlant()
  const rotors: Group[] = [], water: Mesh[] = [], guards: Mesh[] = []
  let blades = 0
  root.traverse(object => {
    if (object.name.startsWith('Rotor_')) rotors.push(object as Group)
    if (object.name.endsWith('_Water')) water.push(object as Mesh)
    if (object.name === 'Swept_blade') blades++
    if (object.name === 'Fan_guard_ring') guards.push(object as Mesh)
  })
  expect(rotors).toHaveLength(9); expect(blades).toBe(63)
  expect(guards).toHaveLength(27); expect(water.length).toBeGreaterThanOrEqual(14)
  expect(root.getObjectByName('Potted_tree_front')).toBeUndefined()
  expect(root.getObjectByName('Potted_tree_rear')).toBeUndefined()
  const bounds = new Box3().setFromObject(root)
  expect(bounds.getSize(root.position.clone()).x).toBeCloseTo(15.4)
  const before = guards.map(g => g.quaternion.toArray())
  const initialAngle = rotors[0]!.rotation.y
  updateMatteChillerPlant(root, 1 / 60, true)
  expect(rotors[0]!.rotation.y).toBeGreaterThan(initialAngle)
  expect(rotors[0]!.rotation.y).toBeLessThan(.02)
  for (let i = 0; i < 120; i++) updateMatteChillerPlant(root, 1 / 60, true)
  expect(guards.map(g => g.quaternion.toArray())).toEqual(before)
  const maps = water.map(mesh => (mesh.material as MeshStandardMaterial).map!)
  expect(new Set(maps).size).toBe(2)
  expect(maps[0]!.offset.x).toBeLessThan(0)
  expect(maps.find(t => t !== maps[0])!.offset.x).toBeGreaterThan(0)
  for (let i = 0; i < 180; i++) updateMatteChillerPlant(root, 1 / 60, false)
  const stopped = rotors.map(r => r.rotation.y)
  expect(updateMatteChillerPlant(root, 1 / 60, false)).toBe(false)
  expect(rotors.map(r => r.rotation.y)).toEqual(stopped)
  disposeModelGeometry(root)
})

test('冷站配置可保存并校验速度边界，旧模型保持兼容', () => {
  const settings = { ...createModelSettings('chiller-plant'), processRunning: false, processSpeed: 1.7, flowReverse: true }
  expect(parseModelSettings(JSON.parse(JSON.stringify(settings)))).toEqual(settings)
  expect(() => parseModelSettings({ ...settings, processSpeed: 0 })).toThrow('运行速度')
  expect(() => parseModelSettings({ ...settings, processSpeed: Infinity })).toThrow('运行速度')
  expect(createModelSettings('hvac')).toEqual({ kind: 'hvac', view: 'perspective', autoRotate: false, showGrid: true })
  expect(() => parseModelSettings({ ...settings, part: 'invalid' })).toThrow('冷站部件')
  for (const part of chillerParts.filter(p => p.value !== 'plant')) {
    const model = createMatteChillerPlant(part.value)
    expect(model.children).toHaveLength(1)
    expect(model.getObjectByName('Concrete_floor')).toBeUndefined()
    const bounds = new Box3().setFromObject(model), center = bounds.getCenter(model.position.clone())
    expect(Math.abs(center.x)).toBeLessThan(.001); expect(Math.abs(center.z)).toBeLessThan(.001)
    expect(model.userData.animated).toBe(part.value === 'chiller')
    disposeModelGeometry(model)
  }
})

test('模型库真实渲染冷站，可旋转、启停并导出带九叶轮动画的GLB', async ({ page }) => {
  test.setTimeout(180_000)
  const errors: string[] = []
  page.on('pageerror', e => errors.push(e.message))
  const widget = createWidget('model3d', '磨砂冷站')
  widget.theme = 'light'; widget.model = createModelSettings('chiller-plant')
  await page.addInitScript(widget => {
    localStorage.setItem('xutu-studio.project.v1', JSON.stringify({ schema: 'xutu-studio', version: 1,
      id: 'matte-chiller', name: '磨砂三维冷站', activePageId: 'main', pages: [{ id: 'main', name: '真实三维冷站', data: {
        width: 1280, height: 800, scale: 1, x: 0, y: 0, origin: { x: 0, y: 0 }, pens: [{
          id: 'plant', name: 'studioWidget', label: '磨砂冷站', x: 60, y: 30, width: 1120, height: 740, widget,
        }],
      } }] }))
  }, widget)
  await page.goto('/')
  const viewer = page.locator('.model-viewer'), canvas = viewer.locator('canvas')
  await expect(viewer).toHaveAttribute('data-ready', 'true')
  await expect(viewer).toHaveAttribute('data-model-kind', 'chiller-plant')
  await expect(viewer).toHaveAttribute('data-model-source', 'procedural')
  await expect(page.locator('.model-error')).toHaveCount(0)
  const output = path.resolve('output/matte-chiller-3d')
  await mkdir(output, { recursive: true })
  await viewer.screenshot({ path: path.join(output, '磨砂冷站-编辑器.png') })
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect(page.getByRole('button', { name: '停止三维冷站' })).toBeVisible()
  await expect(viewer).toHaveAttribute('data-process-running', 'true')
  const frame1 = await canvas.screenshot()
  await page.waitForTimeout(330)
  expect((await canvas.screenshot()).equals(frame1)).toBe(false)
  await page.getByRole('button', { name: '停止三维冷站' }).click()
  await expect(viewer).toHaveAttribute('data-process-running', 'false')
  await page.waitForTimeout(1900)
  const stopped = await canvas.screenshot()
  await page.waitForTimeout(250)
  expect((await canvas.screenshot()).equals(stopped)).toBe(true)
  const bounds = (await canvas.boundingBox())!
  await page.mouse.move(bounds.x + bounds.width * .52, bounds.y + bounds.height * .48)
  await page.mouse.down(); await page.mouse.move(bounds.x + bounds.width * .66, bounds.y + bounds.height * .46, { steps: 12 }); await page.mouse.up()
  expect((await canvas.screenshot()).equals(stopped)).toBe(false)
  await page.getByRole('button', { name: '重置模型视角' }).click()
  await viewer.screenshot({ path: path.join(output, '磨砂冷站-三维预览.png') })
  await page.getByRole('button', { name: '启动三维冷站' }).click()
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出冷站GLB模型' }).click()
  const download = await downloadPromise
  await download.saveAs(path.join(output, 'matte-chiller-plant.glb'))
  expect(await download.failure()).toBeNull()
  // Validate the actual binary export rather than trusting the download filename.
  const { readFile } = await import('node:fs/promises')
  const binary = await readFile(path.join(output, 'matte-chiller-plant.glb'))
  expect(binary.toString('utf8', 0, 4)).toBe('glTF')
  const jsonLength = binary.readUInt32LE(12)
  const json = JSON.parse(binary.toString('utf8', 20, 20 + jsonLength))
  expect(json.animations[0].channels).toHaveLength(9)
  expect(json.nodes.filter((n: any) => n.name?.startsWith('Rotor_'))).toHaveLength(9)
  expect(json.meshes.length).toBeGreaterThan(100)
  const imported = await page.evaluate(async base64 => {
    const loaderUrl = new URL('/node_modules/three/examples/jsm/loaders/GLTFLoader.js', location.origin).href
    const { GLTFLoader } = await import(/* @vite-ignore */ loaderUrl)
    const bytes = Uint8Array.from(atob(base64), char => char.charCodeAt(0))
    const gltf = await new GLTFLoader().parseAsync(bytes.buffer, '')
    let rotors = 0, textured = 0
    gltf.scene.traverse((object: any) => {
      if (object.name.startsWith('Rotor_')) rotors++
      if (object.isMesh) {
        const materials = Array.isArray(object.material) ? object.material : [object.material]
        textured += materials.filter((mat: any) => mat.map?.image?.width > 0).length
      }
    })
    return { rotors, textured, tracks: gltf.animations[0].tracks.length }
  }, binary.toString('base64'))
  expect(imported.rotors).toBe(9); expect(imported.tracks).toBe(9); expect(imported.textured).toBeGreaterThan(0)
  // Each equipment variant is rebuilt, fitted and exported through the same editor renderer.
  for (const part of chillerParts.filter(p => p.value !== 'plant')) {
    await page.evaluate(part => {
      const m = (window as any).meta2d, pen = m.findOne('plant')
      m.setValue({ id: pen.id, widget: { ...pen.widget, model: { ...pen.widget.model, part } } }, { history: false, doEvent: true }); m.render()
    }, part.value)
    await expect(viewer).toHaveAttribute('data-ready', 'true')
    const downloadPromise = page.waitForEvent('download')
    await page.getByRole('button', { name: '导出冷站GLB模型' }).click()
    const download = await downloadPromise
    await download.saveAs(path.join(output, download.suggestedFilename()))
    const buffer = await readFile(path.join(output, download.suggestedFilename()))
    const json = JSON.parse(buffer.toString('utf8', 20, 20 + buffer.readUInt32LE(12)))
    expect(json.nodes.some((node: any) => node.name === 'Concrete_floor')).toBe(false)
    expect(json.animations?.[0]?.channels.length ?? 0).toBe(part.value === 'chiller' ? 3 : 0)
    await viewer.screenshot({ path: path.join(output, `${part.label}.png`) })
  }
  await writeFile(path.join(output, '模型说明.txt'), '真实三维冷站：灰白磨砂、工业蓝与淡青色管路。\n编辑器：3D模型 → 工业设备 → 磨砂冷站。在展示部件中选择完整冷站或独立设备。\n预览中拖动旋转、滚轮缩放，支持启停。GLB 包含命名部件和叶轮的循环旋转动画；无箭头水流与缓启停由编辑器运行时驱动。\n')
  expect(errors).toEqual([])
})

test('发布运行页可加载磨砂冷站并在停止后继续旋转查看', async ({ page }) => {
  const widget = createWidget('model3d', '磨砂冷站')
  widget.theme = 'light'; widget.model = { ...createModelSettings('chiller-plant'), processRunning: false }
  const projectId = '2026128374223949826', pageId = '2026128374223949881'
  const row = {
    projectId, projectPageId: pageId, projectPageName: '三维冷站', parentId: '-1', orderNum: 1, type: '2', deployStatus: '1',
    componentInfo: JSON.stringify({ schema: 'xutu-studio', version: 1, id: 'published-3d', name: '三维冷站', projectId, activePageId: 'main', pages: [{ id: 'main', name: '三维冷站', projectPageId: pageId, data: {
      width: 1280, height: 800, pens: [{ id: 'plant', name: 'studioWidget', x: 60, y: 30, width: 1120, height: 740, widget }],
    } }] }),
  }
  await page.route('**/api/**', route => {
    const pathname = new URL(route.request().url()).pathname.replace('/api', '')
    if (pathname === '/scada/' + projectId) return route.fulfill({ json: { code: 200, data: { projectId, projectName: '三维冷站', projectPageId: pageId } } })
    if (pathname === '/projectPage/getProjectPageTree') return route.fulfill({ json: { code: 200, data: [row] } })
    if (pathname === '/projectPage/' + pageId) return route.fulfill({ json: { code: 200, data: row } })
    return route.fallback()
  })
  await page.goto('/preview?projectId=' + projectId + '&projectPageId=' + pageId)
  await expect(page.getByTestId('published-runtime')).toBeVisible()
  await expect(page.locator('.model-viewer')).toHaveAttribute('data-ready', 'true')
  await expect(page.getByRole('button', { name: '启动三维冷站' })).toBeVisible()
  await page.getByRole('button', { name: '启动三维冷站' }).click()
  await expect(page.locator('.model-viewer')).toHaveAttribute('data-process-running', 'true')
  await page.getByRole('button', { name: '停止三维冷站' }).click()
  await expect(page.locator('.model-viewer')).toHaveAttribute('data-process-running', 'false')
  await expect(page.getByRole('button', { name: '重置模型视角' })).toBeVisible()
})

test('模型库入口和部件选择可用，运行属性保存重开保持一致', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('xutu-studio.inspector-layout.v2', '{"mode":"docked"}'))
  await page.goto('/')
  await page.locator('.page-tabs').getByRole('button', { name: '空白画布', exact: true }).click()
  await page.getByRole('button', { name: '3D模型面板', exact: true }).click()
  const card = page.getByRole('button', { name: '添加3D模型 磨砂冷站', exact: true })
  await expect.poll(() => card.locator('img').evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0)
  await card.click()
  await expect(page.locator('.model-viewer')).toHaveAttribute('data-ready', 'true')
  await page.getByRole('switch', { name: '冷站运行', exact: true }).click()
  await page.getByRole('textbox', { name: '冷站运行速度', exact: true }).fill('1.7')
  await page.getByRole('textbox', { name: '冷站运行速度', exact: true }).press('Tab')
  await page.getByRole('switch', { name: '冷站反向流动', exact: true }).click()
  await page.locator('.widget-properties').getByText('完整冷站', { exact: true }).click()
  await page.locator('.n-base-select-option').filter({ hasText: /^循环水泵$/ }).click()
  await page.getByRole('button', { name: '保存', exact: true }).click()
  const saved = await page.evaluate(() => {
    const project = JSON.parse(localStorage.getItem('xutu-studio.project.v1')!)
    return project.pages.find((p: any) => p.id === project.activePageId).data.pens.find((pen: any) => pen.widget?.kind === 'model3d').widget.model
  })
  expect(saved).toMatchObject({ part: 'pump', processRunning: false, processSpeed: 1.7, flowReverse: true, showGrid: false })
  await page.reload()
  await expect(page.locator('.model-viewer')).toHaveAttribute('data-ready', 'true')
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect(page.getByRole('button', { name: '启动三维冷站' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '导出冷站GLB模型' })).toBeVisible()
})
