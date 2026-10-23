import { test, expect } from './fixtures'

test('点击预览直接全屏，隐藏编辑界面，返回编辑退出全屏', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('button', { name: '预览', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect.poll(() => page.evaluate(() => document.fullscreenElement?.classList.contains('studio-shell') ?? false)).toBe(true)
  await expect(page.locator('.topbar')).toBeHidden()
  await expect(page.locator('.canvas-caption')).toBeHidden()
  const canvas = page.locator('.canvas-wrap')
  const bounds = await canvas.boundingBox()
  const viewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }))
  expect(Math.abs(bounds!.y + bounds!.height - viewport.height)).toBeLessThan(1)
  const exit = await page.getByRole('button', { name: '返回编辑', exact: true }).boundingBox()
  expect(exit!.width).toBeLessThan(60)
  expect(exit!.height).toBeLessThan(60)
  await expect.poll(() => page.evaluate(() => (window as any).meta2d.store.data.grid)).toBe(false)
  await page.getByRole('button', { name: '返回编辑', exact: true }).click()
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(false)
  await expect(page.getByRole('button', { name: '预览', exact: true })).toBeVisible()
})

test('浏览器退出全屏后仍可返回编辑或再次全屏', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true)
  // Simulate the browser fullscreen-exit lifecycle used by Esc.
  await page.evaluate(() => document.exitFullscreen())
  await expect(page.getByRole('button', { name: '全屏预览', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '全屏预览', exact: true }).click()
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true)
  await page.getByRole('button', { name: '返回编辑', exact: true }).click()
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(false)
})

test('全屏申请被浏览器拒绝时保留普通预览与返回入口', async ({ page }) => {
  await page.addInitScript(() => {
    Element.prototype.requestFullscreen = () => Promise.reject(new DOMException('Fullscreen denied', 'NotAllowedError'))
  })
  await page.goto('/')
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect(page.getByRole('button', { name: '返回编辑', exact: true })).toBeVisible()
  expect(await page.evaluate(() => !!document.fullscreenElement)).toBe(false)
  await page.getByRole('button', { name: '返回编辑', exact: true }).click()
  await expect(page.getByRole('button', { name: '预览', exact: true })).toBeVisible()
})
