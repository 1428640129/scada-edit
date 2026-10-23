import { test, expect, type Page } from './fixtures'

async function empty(page: Page) {
  await page.goto('/')
  await page.locator('.page-tabs').getByRole('button', { name: '空白画布', exact: true }).click()
}
async function view(page: Page) {
  return page.evaluate(() => {
    const m = (window as any).meta2d
    return { x: m.store.data.x, y: m.store.data.y, scale: m.store.data.scale }
  })
}
async function center(page: Page) {
  const box = (await page.getByTestId('meta2d-canvas').boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
}
async function drag(
  page: Page,
  from: { x: number; y: number },
  dx: number,
  dy: number,
  button: 'left' | 'middle' | 'right' = 'left',
) {
  await page.mouse.move(from.x, from.y)
  await page.waitForTimeout(70)
  await page.mouse.down({ button })
  await page.mouse.move(from.x + dx, from.y + dy, { steps: 8 })
  await page.mouse.up({ button })
}
async function penCenter(page: Page, index = 0) {
  return page.evaluate((index) => {
    const m = (window as any).meta2d
    const r = m.store.data.pens[index].calculative.worldRect
    const b = m.canvas.externalElements.getBoundingClientRect()
    return {
      x: b.left + m.store.data.x + r.x + r.width / 2,
      y: b.top + m.store.data.y + r.y + r.height / 2,
    }
  }, index)
}

test('空白处左键平移跟随鼠标，空白提示同步且自动保存，缩放后仍按屏幕距离移动', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await empty(page)
  const before = await view(page)
  const hint = (await page.locator('.canvas-empty').boundingBox())!
  await drag(page, await center(page), 110, 70)
  const after = await view(page)
  expect(after.x - before.x).toBe(110)
  expect(after.y - before.y).toBe(70)
  const movedHint = (await page.locator('.canvas-empty').boundingBox())!
  expect(movedHint.x - hint.x).toBeCloseTo(110)
  expect(movedHint.y - hint.y).toBeCloseTo(70)
  await expect
    .poll(() =>
      page.evaluate(() => {
        const p = JSON.parse(localStorage.getItem('xutu-studio.project.v1')!)
        if (!p) return null
        const data = p.pages.find((item: any) => item.id === p.activePageId).data
        return { x: data.x, y: data.y, scale: data.scale }
      }),
    )
    .toEqual(after)
  await page.reload()
  await expect(page.locator('.canvas-empty')).toBeVisible()
  expect(await view(page)).toEqual(after)
  await page.getByRole('button', { name: '放大', exact: true }).click()
  const zoomed = await view(page)
  await drag(page, await center(page), -80, 35)
  expect((await view(page)).x - zoomed.x).toBe(-80)
  expect((await view(page)).y - zoomed.y).toBe(35)
  await page.getByRole('button', { name: '适应画布', exact: true }).click()
  const restored = (await page.locator('.canvas-empty').boundingBox())!
  const c = await center(page)
  expect(Math.abs(restored.x + restored.width / 2 - c.x)).toBeLessThan(2)
  expect(errors).toEqual([])
})

test('手形、空格、中键和右键只平移视口；普通组件拖动仍可编辑，输入空格不切换工具', async ({
  page,
}) => {
  await empty(page)
  await page.getByRole('button', { name: '添加矩形', exact: true }).click()
  const original = await page.evaluate(() => {
    const p = (window as any).meta2d.store.data.pens[0]
    return { x: p.x, y: p.y, width: p.width, height: p.height }
  })
  await page.getByRole('button', { name: '平移画布', exact: true }).click()
  await expect(page.getByTestId('meta2d-canvas')).toHaveClass(/is-pan-ready/)
  let before = await view(page)
  await drag(page, await penCenter(page), 70, 25)
  expect((await view(page)).x - before.x).toBe(70)
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('meta2d-canvas')).not.toHaveClass(/is-pan-ready/)
  await page.mouse.move((await penCenter(page)).x, (await penCenter(page)).y)
  await page.keyboard.down('Space')
  await expect(page.getByTestId('meta2d-canvas')).toHaveClass(/is-pan-ready/)
  before = await view(page)
  await drag(page, await penCenter(page), -50, 20)
  await page.keyboard.up('Space')
  expect((await view(page)).x - before.x).toBe(-50)
  for (const button of ['middle', 'right'] as const) {
    before = await view(page)
    await drag(page, await penCenter(page), 35, -15, button)
    expect((await view(page)).x - before.x).toBe(35)
  }
  expect(
    await page.evaluate(() => {
      const p = (window as any).meta2d.store.data.pens[0]
      return { x: p.x, y: p.y, width: p.width, height: p.height }
    }),
  ).toEqual(original)
  before = await view(page)
  await drag(page, await penCenter(page), 55, 25)
  expect(await view(page)).toEqual(before)
  expect(await page.evaluate(() => (window as any).meta2d.store.data.pens[0].x)).not.toBe(
    original.x,
  )
  const name = page.getByRole('textbox', { name: '组件名称', exact: true })
  await name.fill('设备')
  await name.press('End')
  await page.keyboard.press('Space')
  await expect(name).toHaveValue('设备 ')
  await expect(page.getByTestId('meta2d-canvas')).not.toHaveClass(/is-pan-ready/)
})

test('保留 Ctrl 框选，预览遵守移动开关，退出预览恢复设计视口', async ({ page }) => {
  await empty(page)
  await page.getByRole('button', { name: '添加矩形', exact: true }).click()
  const p = await penCenter(page)
  const before = await view(page)
  await page.keyboard.down('Control')
  await drag(page, { x: p.x - 120, y: p.y - 100 }, 240, 200)
  await page.keyboard.up('Control')
  expect(await view(page)).toEqual(before)
  await expect(page.locator('.statusbar')).toContainText('已选择 1 个')
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect(page.getByRole('button', { name: '平移画布', exact: true })).toBeDisabled()
  const locked = await view(page)
  const box = (await page.getByTestId('meta2d-canvas').boundingBox())!
  await drag(page, { x: box.x + 100, y: box.y + 140 }, 60, 40)
  expect(await view(page)).toEqual(locked)
  await page.getByRole('button', { name: '返回编辑', exact: true }).click()
  await page.getByRole('button', { name: '画布设置', exact: true }).click()
  await page.getByRole('switch', { name: '预览允许移动', exact: true }).click()
  await page.getByRole('button', { name: '预览', exact: true }).click()
  const unlocked = await view(page)
  await page.getByRole('button', { name: '平移画布', exact: true }).click()
  await drag(page, await penCenter(page), 60, 40)
  expect((await view(page)).x - unlocked.x).toBe(60)
  await page.getByRole('button', { name: '返回编辑', exact: true }).click()
  expect(await view(page)).toEqual(before)
  await expect(page.getByTestId('meta2d-canvas')).not.toHaveClass(/is-panning|is-pan-ready/)
})

test('鼠标移出画布松开和窗口失焦均结束拖动，不会粘住画布', async ({ page }) => {
  await empty(page)
  const box = (await page.getByTestId('meta2d-canvas').boundingBox())!
  await drag(page, { x: box.x + 30, y: box.y + 180 }, -65, 20)
  await expect(page.getByTestId('meta2d-canvas')).not.toHaveClass(/is-panning/)
  const stopped = await view(page)
  await page.mouse.move(box.x + 100, box.y + 250)
  expect(await view(page)).toEqual(stopped)
  await page.keyboard.down('Space')
  await page.mouse.down()
  await page.mouse.move(box.x + 150, box.y + 300, { steps: 6 })
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await page.keyboard.up('Space')
  await page.mouse.up()
  await expect(page.getByTestId('meta2d-canvas')).not.toHaveClass(/is-panning|is-pan-ready/)
})
