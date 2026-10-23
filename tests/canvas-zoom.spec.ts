import { test, expect, type Page } from './fixtures'

async function scale(page: Page) {
  return page.evaluate(() => (window as any).meta2d.store.data.scale as number)
}
async function wheel(page: Page, deltaY: number) {
  const box = (await page.getByTestId('meta2d-canvas').boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.wheel(0, deltaY)
  await page.evaluate(() => new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  }))
}
async function openBlank(page: Page) {
  await page.goto('/')
  await page.locator('.page-tabs').getByRole('button', { name: '空白画布', exact: true }).click()
  await page.getByRole('button', { name: '重置缩放', exact: true }).click()
}

test('滚轮和按钮使用相同步进，从任意比例都能缩到 10% 并放大到 500%', async ({ page }) => {
  await openBlank(page)
  await expect.poll(() => scale(page)).toBe(1)
  for (let percent = 90; percent >= 10; percent -= 10) {
    await wheel(page, 120)
    await expect.poll(() => scale(page)).toBe(percent / 100)
  }
  await wheel(page, 120)
  expect(await scale(page)).toBe(0.1)
  await expect(page.locator('.zoom-number')).toHaveText('10%')
  await page.getByRole('button', { name: '放大', exact: true }).click()
  expect(await scale(page)).toBe(0.2)
  await page.getByRole('button', { name: '缩小', exact: true }).click()
  expect(await scale(page)).toBe(0.1)

  // Fit-to-canvas and restored pages often start between the toolbar's 10% steps.
  for (const start of [0.15, 0.201, 0.29999999999999]) {
    await page.evaluate(value => (window as any).meta2d.scale(value), start)
    await wheel(page, 120)
    await wheel(page, 120)
    expect(await scale(page)).toBe(0.1)
    await page.evaluate(value => (window as any).meta2d.scale(value), start)
    await page.getByRole('button', { name: '缩小', exact: true }).click()
    await page.getByRole('button', { name: '缩小', exact: true }).click()
    expect(await scale(page)).toBe(0.1)
  }
  await page.evaluate(() => (window as any).meta2d.scale(4.95))
  await wheel(page, -120)
  expect(await scale(page)).toBe(5)
  await page.getByRole('button', { name: '放大', exact: true }).click()
  expect(await scale(page)).toBe(5)
  await page.getByRole('button', { name: '缩小', exact: true }).click()
  expect(await scale(page)).toBe(4.9)
})

test('预览缩放开关仍生效，退出预览和切换画布后缩放边界保持一致', async ({ page }) => {
  await openBlank(page)
  await page.getByRole('button', { name: '预览', exact: true }).click()
  const lockedScale = await scale(page)
  await expect(page.getByRole('button', { name: '缩小', exact: true })).toBeDisabled()
  await wheel(page, 120)
  expect(await scale(page)).toBe(lockedScale)
  await page.getByRole('button', { name: '返回编辑', exact: true }).click()
  await page.getByRole('button', { name: '添加矩形', exact: true }).click()
  const point = await page.evaluate(() => {
    const editor = (window as any).meta2d
    const rect = editor.store.active[0].calculative.worldRect
    const bounds = editor.canvas.externalElements.getBoundingClientRect()
    return {
      x: bounds.left + (editor.store.data.x || 0) + rect.x + rect.width / 2,
      y: bounds.top + (editor.store.data.y || 0) + rect.y + rect.height / 2,
    }
  })
  await page.mouse.dblclick(point.x, point.y)
  await expect(page.getByRole('dialog', { name: '属性设置', exact: true })).toBeVisible()
  await page.evaluate(() => (window as any).meta2d.inactive())
  await page.getByRole('switch', { name: '预览允许缩放', exact: true }).click()
  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect(page.getByRole('button', { name: '缩小', exact: true })).toBeEnabled()
  await page.evaluate(() => (window as any).meta2d.scale(0.15))
  await wheel(page, 120)
  expect(await scale(page)).toBe(0.1)
  await page.getByRole('button', { name: '返回编辑', exact: true }).click()
  expect(await scale(page)).toBe(1)
  await page.locator('.page-tabs').getByRole('button', { name: '设备总览', exact: true }).click()
  await page.evaluate(() => (window as any).meta2d.scale(0.15))
  await wheel(page, 120)
  expect(await scale(page)).toBe(0.1)
})
