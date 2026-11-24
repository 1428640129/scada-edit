import { test, expect } from './fixtures'
import { Box3, PerspectiveCamera, Vector3 } from 'three'
import { fitModelCamera } from '../src/core/model-camera'
import { createModelGeometry, disposeModelGeometry } from '../src/core/industrial-model-geometry'
import { modelKinds } from '../src/core/model-catalog'
import { createWidget } from '../src/core/widgets'

function projectedCorners(camera: PerspectiveCamera, box: Box3) {
  return [box.min.x, box.max.x].flatMap(x => [box.min.y, box.max.y].flatMap(y =>
    [box.min.z, box.max.z].map(z => new Vector3(x, y, z).project(camera))))
}
test('所有模型在横屏、竖屏及三个视角下边界完整，自动旋转不超出取景范围', () => {
  for (const kind of modelKinds) {
    const model = createModelGeometry(kind, '#4f86f7', false)
    const box = new Box3().setFromObject(model)
    for (const aspect of [.4, 1, 1.5, 3]) {
      for (const direction of [new Vector3(1, .76, 1.28), new Vector3(0, .25, 1), new Vector3(0, 1, .001)]) {
        const camera = new PerspectiveCamera(36, aspect, .1, 200)
        fitModelCamera(camera, box, direction)
        for (const point of projectedCorners(camera, box)) {
          expect(Math.abs(point.x), kind).toBeLessThan(.9)
          expect(Math.abs(point.y), kind).toBeLessThan(.9)
          expect(point.z).toBeGreaterThan(-1); expect(point.z).toBeLessThan(1)
        }
      }
    }
    const camera = new PerspectiveCamera(36, 1.5, .1, 200)
    const center = box.getCenter(new Vector3())
    const distance = fitModelCamera(camera, box, new Vector3(1, .76, 1.28), true)
    for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 4) {
      camera.position.copy(center).add(new Vector3(Math.sin(angle), .4, Math.cos(angle)).normalize().multiplyScalar(distance))
      camera.lookAt(center); camera.updateMatrixWorld(true)
      for (const point of projectedCorners(camera, box)) {
        expect(Math.abs(point.x), kind).toBeLessThan(1)
        expect(Math.abs(point.y), kind).toBeLessThan(1)
      }
    }
    disposeModelGeometry(model)
  }
})

for (const [kind, label] of [['tower', '商务高楼'], ['park', '智慧软件园']] as const) {
test(`${label}实际资源在编辑、预览和调整宽高后均有完整楼顶和底座`, async ({ page }) => {
  test.setTimeout(90_000)
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message))
  const widget = createWidget('model3d', label)
  widget.model = { kind, view: 'perspective', autoRotate: false, showGrid: false }
  await page.addInitScript(widget => {
    localStorage.setItem('xutu-studio.project.v1', JSON.stringify({ schema: 'xutu-studio', version: 1,
      id: 'fit-test', name: '模型取景', activePageId: 'main', pages: [{ id: 'main', name: '模型画布', data: {
        width: 1280, height: 720, scale: 1, x: 0, y: 0, origin: { x: 0, y: 0 }, pens: [{
          id: 'tower', name: 'studioWidget', label: '商务高楼', x: 100, y: 50, width: 640, height: 420, widget,
        }],
      } }] }))
  }, widget)
  await page.goto('/')
  const viewer = page.locator('.model-viewer'), canvas = page.getByTestId('model-renderer').locator('canvas')
  await expect(viewer).toHaveAttribute('data-ready', 'true')
  await expect(viewer).toHaveAttribute('data-model-source', 'asset')
  // A solid test-only background makes cut-off geometry detectable independently of the viewer gradient.
  const backdrop = await page.addStyleTag({ content: '.model-viewer { background: rgb(255, 0, 255) !important; border-radius: 0 !important }' })
  async function check() {
    await expect.poll(async () => canvas.evaluate(el => {
      const c = el as HTMLCanvasElement
      return Math.abs(c.width / c.height - c.clientWidth / c.clientHeight)
    })).toBeLessThan(.02)
    const hidden = await page.addStyleTag({ content: '.model-viewer button { visibility: hidden !important }' })
    const screenshot = await canvas.screenshot()
    await hidden.evaluate(el => el.parentNode?.removeChild(el))
    const pixels = await page.evaluate(async source => {
      const image = new Image(); image.src = source; await image.decode()
      const sample = document.createElement('canvas'); sample.width = image.width; sample.height = image.height
      const ctx = sample.getContext('2d')!; ctx.drawImage(image, 0, 0)
      const pixels = ctx.getImageData(0, 0, image.width, image.height).data
      let minX = image.width, minY = image.height, maxX = 0, maxY = 0, count = 0
      // Fractional canvas placement can include one surrounding pixel in a screenshot crop.
      for (let y = 1; y < image.height - 1; y++) for (let x = 1; x < image.width - 1; x++) {
        const i = (y * image.width + x) * 4
        // Ignore the magenta backdrop and white antialiasing at fractional canvas edges.
        if (pixels[i]! > 240 && pixels[i + 2]! > 240) continue
        count++; minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y)
      }
      return { minX: minX / image.width, minY: minY / image.height,
        maxX: maxX / image.width, maxY: maxY / image.height, coverage: count / (image.width * image.height) }
    }, 'data:image/png;base64,' + screenshot.toString('base64'))
    expect(pixels.coverage).toBeGreaterThan(.025)
    expect(pixels.minX).toBeGreaterThan(.02); expect(pixels.minY).toBeGreaterThan(.02)
    expect(pixels.maxX).toBeLessThan(.98); expect(pixels.maxY).toBeLessThan(.98)
  }
  async function dimensions(width: number, height: number) {
    await page.evaluate(({ width, height }) => {
      const m = (window as any).meta2d
      m.setValue({ id: 'tower', width, height }, { history: false, doEvent: false }); m.render()
    }, { width, height })
    await check()
  }
  for (const view of ['perspective', 'front', 'top']) {
    await page.evaluate(view => {
      const m = (window as any).meta2d, pen = m.store.data.pens[0]
      m.setValue({ id: pen.id, widget: { ...pen.widget, model: { ...pen.widget.model, view } } }, { history: false, doEvent: true }); m.render()
    }, view)
    await dimensions(640, 420)
    await dimensions(720, 250)
    await dimensions(260, 440)
  }
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await dimensions(700, 300)
  await page.getByRole('button', { name: '重置模型视角', exact: true }).click(); await check()
  await dimensions(280, 440)
  await page.getByRole('button', { name: '返回编辑', exact: true }).click(); await check()
  await backdrop.evaluate(el => (el as Element).remove())
  await page.evaluate(() => {
    const m = (window as any).meta2d, pen = m.store.data.pens[0]
    m.setValue({ id: pen.id, width: 640, height: 420, widget: { ...pen.widget, model: { ...pen.widget.model, view: 'perspective' } } }, { history: false, doEvent: true }); m.render()
  })
  await canvas.screenshot({ path: test.info().outputPath(`${kind}-complete.png`) })
  expect(errors).toEqual([])
})
}
