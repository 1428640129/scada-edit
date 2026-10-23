import { blankData } from '../src/core/demo'
import { test, expect, type Page } from './fixtures'

// Two 1px frames (red/green), 240ms each, looping forever.
const gif = Buffer.from([
  ...Buffer.from('GIF89a'), 1, 0, 1, 0, 128, 0, 0, 255, 0, 0, 0, 255, 0,
  33, 255, 11, ...Buffer.from('NETSCAPE2.0'), 3, 1, 0, 0, 0,
  33, 249, 4, 0, 24, 0, 0, 0, 44, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 68, 1, 0,
  33, 249, 4, 0, 24, 0, 0, 0, 44, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 76, 1, 0, 59,
])
const gifData = 'data:image/gif;base64,' + gif.toString('base64')
const key = 'xutu-studio.project.v1'

async function setup(page: Page, image = gifData) {
  await page.addInitScript(({ key, json }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, json)
  }, {
    key,
    json: JSON.stringify({
      schema: 'xutu-studio', version: 1, id: 'gif-test', name: 'GIF 测试', activePageId: 'p1',
      pages: [
        { id: 'p1', name: '动画画布', data: { ...blankData(), pens: [{
          id: 'animation', name: 'rectangle', label: '设备.gif', image, imageRatio: true,
          studioResource: { resourceId: '100' },
          x: 500, y: 300, width: 240, height: 180, lineWidth: 0,
        }, {
          id: 'cover', name: 'rectangle', x: 500, y: 300, width: 240, height: 180,
          background: '#0000ff', lineWidth: 0, visible: false,
        }] } },
        { id: 'p2', name: '空白画布', data: blankData() },
      ],
    }),
  })
  await page.goto('/')
  await expect.poll(() => page.evaluate(() =>
    (window as any).meta2d?.findOne('animation')?.calculative?.img?.naturalWidth,
  )).toBe(1)
}

async function pixel(page: Page) {
  const at = await page.evaluate(() => {
    const editor = (window as any).meta2d
    const rect = editor.findOne('animation').calculative.worldRect
    const bounds = editor.canvas.externalElements.getBoundingClientRect()
    return {
      x: bounds.left + editor.store.data.x + rect.x + rect.width / 2,
      y: bounds.top + editor.store.data.y + rect.y + rect.height / 2,
    }
  })
  const png = await page.screenshot()
  return page.evaluate(async ({ bytes, at }) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(bytes)], { type: 'image/png' }))
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    const rgb = Array.from(ctx.getImageData(Math.round(at.x), Math.round(at.y), 1, 1).data).slice(0, 3)
    bitmap.close()
    return rgb
  }, { bytes: Array.from(png), at })
}

async function expectPlaying(page: Page) {
  await expect.poll(() => page.evaluate(() =>
    !!(window as any).meta2d?.findOne('animation')?.calculative?.worldRect,
  )).toBe(true)
  // Check actual composited pixels: an <img> existing or loading is insufficient.
  await expect.poll(() => pixel(page), { intervals: [80], timeout: 4000 }).toEqual([255, 0, 0])
  await expect.poll(() => pixel(page), { intervals: [80], timeout: 4000 }).toEqual([0, 255, 0])
}

test('已保存的 GIF 在编辑、预览和重新打开后持续播放', async ({ page }) => {
  await setup(page)
  await expectPlaying(page)
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expectPlaying(page)
  await page.getByRole('button', { name: '返回编辑', exact: true }).click()
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.reload()
  await expectPlaying(page)
  await page.locator('.page-tabs').getByRole('button', { name: '空白画布', exact: true }).click()
  await expect(page.locator('.studio-gif-image')).toHaveCount(0)
  await page.locator('.page-tabs').getByRole('button', { name: '动画画布', exact: true }).click()
  await expectPlaying(page)
})

test('跨域 GIF 带查询参数可播放，并保持图层遮挡、变换与显隐', async ({ page }) => {
  const source = 'http://127.0.0.1:8892/material-test/pump.GIF?version=1'
  await page.route('**/material-test/pump.GIF?**', (route) =>
    route.fulfill({ contentType: 'image/gif', body: gif }),
  )
  await setup(page, source)
  await expectPlaying(page)
  await page.evaluate(() => (window as any).meta2d.setValue(
    { id: 'cover', visible: true }, { render: true },
  ))
  await expect.poll(() => pixel(page)).toEqual([0, 0, 255])
  await page.evaluate(() => {
    const editor = (window as any).meta2d
    editor.setValue({ id: 'cover', visible: false }, { render: true })
    editor.setValue({ id: 'animation', rotate: 30, flipX: true }, { render: true })
    editor.scale(0.75)
  })
  await expectPlaying(page)
  await page.evaluate(() => (window as any).meta2d.setValue(
    { id: 'animation', visible: false }, { render: true },
  ))
  await expect(page.locator('.studio-gif-image')).toHaveCount(0)
  await page.evaluate(() => (window as any).meta2d.setValue(
    { id: 'animation', visible: true }, { render: true },
  ))
  await expectPlaying(page)
})
