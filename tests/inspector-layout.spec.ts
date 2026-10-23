import { test, expect, type Page, type Locator } from './fixtures'

async function setMode(page: Page, label: '弹窗' | '右侧栏') {
  await page.getByRole('button', { name: '属性面板显示方式', exact: true }).click()
  await page.getByText(label, { exact: true }).click()
}
async function expectCentered(page: Page, popup: Locator) {
  await expect
    .poll(async () => {
      const box = (await popup.boundingBox())!
      const size = page.viewportSize()!
      return (
        Math.abs(box.x + box.width / 2 - size.width / 2) < 1 &&
        Math.abs(box.y + box.height / 2 - size.height / 2) < 1
      )
    })
    .toBe(true)
}

async function doubleClickSelected(page: Page) {
  const point = await page.evaluate(() => {
    const meta2d = (window as any).meta2d
    const pen = meta2d.store.active?.[0]
    if (!pen) throw new Error('没有选中的组件')
    const rect = pen.calculative.worldRect
    const bounds = meta2d.canvas.externalElements.getBoundingClientRect()
    return {
      x: bounds.left + (meta2d.store.data.x || 0) + rect.x + rect.width / 2,
      y: bounds.top + (meta2d.store.data.y || 0) + rect.y + rect.height / 2,
    }
  })
  await page.mouse.dblclick(point.x, point.y, { button: 'left' })
}

test('属性弹窗居中带遮罩，锁定画布交互，关闭切换不丢失属性编辑', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  await page.locator('.page-tabs').getByRole('button', { name: '空白画布', exact: true }).click()
  const canvas = page.getByTestId('meta2d-canvas')
  const fullWidth = (await canvas.boundingBox())!.width
  const popup = page.getByRole('dialog', { name: '属性设置', exact: true })
  await expect(popup).toBeHidden()
  const add = page.getByRole('button', { name: '添加矩形', exact: true })
  await add.click()
  const addBox = (await add.boundingBox())!
  await doubleClickSelected(page)
  await expect(popup).toBeVisible()
  await page.getByRole('textbox', { name: '组件名称', exact: true }).fill('测量元件')
  await page.locator('.property-tabs .n-tabs-tab').filter({ hasText: '数据' }).click()
  await expect(popup).toHaveAttribute('aria-modal', 'true')
  await expect(page.locator('.n-modal-mask:visible')).toHaveCount(1)
  await expect(page.locator('.inspector')).toHaveCount(1)
  await expectCentered(page, popup)
  await expect(
    page.locator('.property-tabs .n-tabs-tab').filter({ hasText: '数据' }),
  ).toHaveClass(/n-tabs-tab--active/)
  await expect.poll(async () => (await canvas.boundingBox())!.width).toBe(fullWidth)
  await popup.press('Delete')
  await expect(page.locator('.statusbar')).toContainText('1 个图形')
  await page.locator('.property-tabs .n-tabs-tab').filter({ hasText: '设计' }).click()
  await expect(page.getByRole('textbox', { name: '组件名称', exact: true })).toHaveValue('测量元件')
  await page.getByRole('textbox', { name: '宽度', exact: true }).fill('300')
  // Escape commits the focused field and asks before closing unsaved work.
  await page.keyboard.press('Escape')
  await page.locator('.n-dialog').getByRole('button', { name: '确认关闭', exact: true }).click()
  await expect(popup).toBeHidden()
  await doubleClickSelected(page)
  await expect(page.getByRole('textbox', { name: '宽度', exact: true })).toHaveValue('300')
  await popup.getByRole('button', { name: '完成', exact: true }).focus()
  await page.keyboard.press('Tab')
  await expect.poll(() => popup.evaluate((el) => el.contains(document.activeElement))).toBe(true)
  // Clicking the covered component button closes the mask but must not add a shape.
  await page.mouse.click(addBox.x + addBox.width / 2, addBox.y + addBox.height / 2)
  await page.locator('.n-dialog').getByRole('button', { name: '确认关闭', exact: true }).click()
  await expect(popup).toBeHidden()
  await expect(page.locator('.statusbar')).toContainText('1 个图形')
  await add.click()
  await doubleClickSelected(page)
  await expect(page.getByRole('textbox', { name: '组件名称', exact: true })).toHaveValue('矩形')
  await setMode(page, '右侧栏')
  await expect(page.locator('.inspector')).not.toHaveClass(/inspector-modal/)
  await expect(page.locator('.n-modal-mask:visible')).toHaveCount(0)
  await expect
    .poll(async () => (await canvas.boundingBox())!.width)
    .toBeLessThan(fullWidth - 200)
  await setMode(page, '弹窗')
  await expect(popup).toBeVisible()
  await page.getByRole('button', { name: '关闭属性弹窗', exact: true }).click()
  await page.locator('.n-dialog').getByRole('button', { name: '确认关闭', exact: true }).click()
  await expect(popup).toBeHidden()
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.reload()
  await expect(page.locator('.studio-shell')).toBeVisible()
  await expect(popup).toBeHidden()
  expect(
    await page.evaluate(() =>
      JSON.parse(localStorage.getItem('xutu-studio.inspector-layout.v2')!),
    ),
  ).toEqual({ mode: 'modal' })
  const saved = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('xutu-studio.project.v1')!),
  )
  const data = saved.pages.find((p: any) => p.id === saved.activePageId).data
  expect(data.pens.find((p: any) => p.label === '测量元件').width / data.scale).toBeCloseTo(300)
  expect(data.pens).toHaveLength(2)
  expect(errors).toEqual([])
})

test('旧浮窗偏好迁移为弹窗，支持自适应、深浅色、下拉选择及嵌套数据编辑', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(() => {
    if (!localStorage.getItem('xutu-studio.inspector-layout.v1'))
      localStorage.setItem(
        'xutu-studio.inspector-layout.v1',
        JSON.stringify({ mode: 'floating', x: -9000, y: 5000 }),
      )
  })
  await page.goto('/')
  const popup = page.locator('.inspector-dialog-host')
  await expect(page.locator('.studio-shell')).toBeVisible()
  await expect(popup).toBeHidden()
  await page.evaluate(() => {
    const meta2d = (window as any).meta2d
    meta2d.active([meta2d.store.data.pens.find((pen: any) => !pen.parentId)])
  })
  await doubleClickSelected(page)
  await expect(popup).toBeVisible()
  await expectCentered(page, popup)
  await expect(page.locator('.statusbar')).toContainText('26 个图形')
  await expect(page.getByText('画布暂时无法加载', { exact: true })).toHaveCount(0)
  await expect(popup).toHaveCSS('background-color', 'rgb(30, 36, 48)')
  expect(
    await page.evaluate(() => JSON.parse(localStorage.getItem('xutu-studio.inspector-layout.v2')!)),
  ).toEqual({ mode: 'modal' })
  await expect(popup).toHaveCSS('transform', 'none')
  const initialBox = (await popup.boundingBox())!
  const header = (await page.locator('#inspector-title').boundingBox())!
  await page.mouse.move(header.x + 20, header.y + header.height / 2)
  await page.mouse.down()
  await page.mouse.move(header.x - 100, header.y + header.height / 2 + 50, { steps: 6 })
  await page.mouse.up()
  await expect.poll(async () => Math.round((await popup.boundingBox())!.x - initialBox.x)).toBe(-120)
  await expect.poll(async () => Math.round((await popup.boundingBox())!.y - initialBox.y)).toBe(50)
  await expect(page.locator('.inspector-heading')).not.toHaveClass(/is-dragging/)
  await page.setViewportSize({ width: 1100, height: 640 })
  await expect.poll(async () => {
    const rect = (await popup.boundingBox())!
    return rect.x >= 8 && rect.y >= 8 && rect.x + rect.width <= 1092 && rect.y + rect.height <= 632
  }).toBe(true)
  const box = (await popup.boundingBox())!
  expect(box.y).toBeGreaterThanOrEqual(0)
  expect(box.y + box.height).toBeLessThanOrEqual(640)
  expect(
    await popup
      .locator('.property-tabs > .n-tabs-pane-wrapper')
      .evaluate((el) => el.scrollHeight > el.clientHeight),
  ).toBe(true)
  await page.evaluate(() => (window as any).meta2d.inactive())
  await expect(page.getByRole('textbox', { name: '画布宽度', exact: true })).toBeVisible()
  await popup.locator('.n-select').first().click()
  await page.getByText('Full HD · 1920 × 1080', { exact: true }).click()
  await expect(page.getByRole('textbox', { name: '画布宽度', exact: true })).toHaveValue('1920')
  await popup.getByRole('button', { name: '完成', exact: true }).click()
  await page.getByRole('button', { name: '切换到浅色模式', exact: true }).click()
  await page.locator('.page-tabs').getByRole('button', { name: '空白画布', exact: true }).click()
  await page.getByRole('textbox', { name: '搜索资源' }).fill('表格')
  await page.getByRole('button', { name: '添加表格', exact: true }).click()
  await doubleClickSelected(page)
  await expect(popup).toHaveCSS('background-color', 'rgb(255, 255, 255)')
  await page.getByRole('button', { name: '编辑表格数据', exact: true }).click()
  const nested = page.locator('.n-card.n-modal:visible')
  await expect(nested).toBeVisible()
  await nested.locator('textarea').focus()
  await page.keyboard.press('Escape')
  await expect(nested).toHaveCount(0)
  await expect(popup).toBeVisible()
  await page.getByRole('button', { name: '编辑表格数据', exact: true }).click()
  await nested.locator('textarea').fill(
    JSON.stringify({
      columns: [{ key: 'name', title: '设备' }],
      rows: [{ name: '泵站 A' }],
    }),
  )
  await nested.getByRole('button', { name: '应用数据', exact: true }).click()
  await expect(nested).toHaveCount(0)
  await expect(popup).toBeVisible()
  await expect(page.locator('[data-widget-kind="table"] .n-data-table-tbody')).toContainText(
    '泵站 A',
  )
  await popup.getByRole('button', { name: '完成', exact: true }).click()
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.reload()
  await expect(page.locator('.studio-shell')).toBeVisible()
  await expect(popup).toBeHidden()
  await page.evaluate(() => {
    const meta2d = (window as any).meta2d
    const table = meta2d.store.data.pens.find((pen: any) => pen.widget?.kind === 'table')
    meta2d.active([table])
  })
  await doubleClickSelected(page)
  await expect(popup).toBeVisible()
  await expectCentered(page, popup)
  expect(errors).toEqual([])
})
