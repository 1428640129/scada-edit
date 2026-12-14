import { test, expect, type Page } from './fixtures'
import { createWidget } from '../src/core/widgets'

async function openPark(page: Page, width = 960, height = 600) {
  const widget = createWidget('model3d', '智慧软件园')
  widget.theme = 'dark'
  widget.model = { kind: 'park', view: 'perspective', autoRotate: false, showGrid: true, parkWaterRunning: false }
  await page.addInitScript(({ widget, width, height }) => {
    if (localStorage.getItem('xutu-studio.project.v1')) return
    localStorage.setItem('xutu-studio.project.v1', JSON.stringify({
      schema: 'xutu-studio', version: 1, id: 'park-test', name: '园区模型', activePageId: 'main',
      pages: [{ id: 'main', name: '园区模型', data: { width: 1280, height: 720, scale: 1,
        x: 0, y: 0, origin: { x: 0, y: 0 }, pens: [{
          id: 'park', name: 'studioWidget', label: '智慧软件园', x: 100, y: 50, width, height, widget,
        }],
      } }],
    }))
  }, { widget, width, height })
  await page.goto('/')
  await expect(page.locator('.model-viewer')).toHaveAttribute('data-ready', 'true')
}

test('软件园真实模型支持预览旋转、缩放、复位和重新打开', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', error => errors.push(error.message))
  await openPark(page)
  const viewer = page.locator('.model-viewer')
  const canvas = viewer.locator('canvas')
  await expect(viewer).toHaveAttribute('data-model-source', 'asset')
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await page.getByRole('button', { name: '重置模型视角', exact: true }).click()
  await page.mouse.move(0, 0)
  const initial = await canvas.screenshot()
  await canvas.screenshot({ path: test.info().outputPath('software-park-initial.png') })
  const bounds = (await canvas.boundingBox())!
  const x = bounds.x + bounds.width / 2, y = bounds.y + bounds.height / 2
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x + 100, y + 35, { steps: 10 })
  await page.mouse.up()
  await expect.poll(async () => (await canvas.screenshot()).equals(initial)).toBe(false)
  const rotated = await canvas.screenshot()
  await page.mouse.wheel(0, -180)
  await expect.poll(async () => (await canvas.screenshot()).equals(rotated)).toBe(false)
  await page.getByRole('button', { name: '重置模型视角', exact: true }).click()
  await page.mouse.move(0, 0)
  // Transparent floors can change antialiased edge pixels after OrbitControls reconstructs its angles.
  await expect.poll(async () => {
    const current = await canvas.screenshot()
    return page.evaluate(async sources => {
      const samples = await Promise.all(sources.map(async source => {
        const image = new Image(); image.src = source; await image.decode()
        const sample = document.createElement('canvas'); sample.width = image.width; sample.height = image.height
        const context = sample.getContext('2d')!; context.drawImage(image, 0, 0)
        return context.getImageData(0, 0, image.width, image.height).data
      }))
      let difference = 0
      for (let i = 0; i < samples[0]!.length; i++) difference += Math.abs(samples[0]![i]! - samples[1]![i]!)
      return difference / samples[0]!.length
    }, [initial, current].map(buffer => 'data:image/png;base64,' + buffer.toString('base64')))
  }).toBeLessThan(0.5)
  await canvas.screenshot({ path: test.info().outputPath('software-park.png') })
  await page.getByRole('button', { name: '返回编辑', exact: true }).click()
  await page.reload()
  await expect(viewer).toHaveAttribute('data-model-kind', 'park')
  await expect(viewer).toHaveAttribute('data-ready', 'true')
  await expect(viewer).toHaveAttribute('data-model-source', 'asset')
  expect(errors).toEqual([])
})

test('园区资源失败时显示基础模型，重新切换可以恢复真实模型', async ({ page }) => {
  await page.route('**/models/software-park/software-park.glb', route => route.abort())
  await openPark(page)
  const viewer = page.locator('.model-viewer')
  await expect(viewer).toHaveAttribute('data-model-source', 'procedural')
  await expect(viewer.getByRole('status')).toHaveText('资源未加载，显示基础模型')
  await expect(page.locator('.model-error')).toHaveCount(0)
  await page.unroute('**/models/software-park/software-park.glb')
  for (const kind of ['tower', 'park']) {
    await page.evaluate(kind => {
      const editor = (window as any).meta2d, pen = editor.store.data.pens[0]
      editor.setValue({ id: pen.id, widget: { ...pen.widget, model: { ...pen.widget.model, kind } } },
        { history: false, doEvent: true })
      editor.render()
    }, kind)
    await expect(viewer).toHaveAttribute('data-model-kind', kind)
    await expect(viewer).toHaveAttribute('data-ready', 'true')
    await expect(viewer).toHaveAttribute('data-model-source', 'asset')
  }
  await expect(viewer.getByRole('status')).toHaveCount(0)
})

test.describe('高分辨率屏幕和画布放大', () => {
  test.use({ deviceScaleFactor: 2 })
  test('模型在 100% 到 300% 缩放后重新渲染，像素数覆盖屏幕实际分辨率', async ({ page }) => {
    await openPark(page, 320, 220)
    const canvas = page.locator('.model-renderer canvas')
    for (const zoom of [1, 2, 3, 1]) {
      await page.evaluate(zoom => {
        const editor = (window as any).meta2d
        editor.scale(zoom)
        editor.render()
      }, zoom)
      await expect.poll(() => canvas.evaluate(element => {
        const canvas = element as HTMLCanvasElement
        const bounds = canvas.getBoundingClientRect()
        return Math.min(canvas.width / bounds.width, canvas.height / bounds.height) / window.devicePixelRatio
      })).toBeGreaterThanOrEqual(0.99)
      expect(await canvas.evaluate(element => {
        const canvas = element as HTMLCanvasElement
        return canvas.width * canvas.height
      })).toBeLessThanOrEqual(12_000_000)
      await expect(page.locator('.model-error')).toHaveCount(0)
    }
    await page.getByRole('button', { name: '预览', exact: true }).click()
    await expect.poll(() => canvas.evaluate(element => {
      const canvas = element as HTMLCanvasElement
      return canvas.width / (canvas.getBoundingClientRect().width * window.devicePixelRatio)
    })).toBeGreaterThanOrEqual(0.99)
  })
})
