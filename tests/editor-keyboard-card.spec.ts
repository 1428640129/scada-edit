import { test, expect, type Page } from './fixtures'
import { createWidget, parseWidget } from '../src/core/widgets'
import { createCardSettings } from '../src/core/card'
import { blankData } from '../src/core/demo'

const projectKey = 'xutu-studio.project.v1'
async function setup(page: Page) {
  const image = await page.evaluate(() => { const canvas = document.createElement('canvas'); canvas.width = 100; canvas.height = 80; const ctx = canvas.getContext('2d')!; ctx.fillStyle = '#3868a8'; ctx.fillRect(0, 0, 100, 80); return canvas.toDataURL() })
  const pens = [
    { id: 'card', name: 'studioWidget', label: '测试卡片', x: 100, y: 100, width: 520, height: 310, lineWidth: 0, widget: { ...createWidget('card', '回路控制'), content: '照明监控卡片内容' } },
    { id: 'image', name: 'rectangle', label: '测试图片素材', x: 750, y: 130, width: 180, height: 120, lineWidth: 0, image },
    { id: 'group', name: 'combine', label: '测试组合', x: 730, y: 440, width: 380, height: 200, children: ['child-card', 'child-image'], showChild: undefined },
    { id: 'child-card', name: 'studioWidget', label: '组合卡片', parentId: 'group', x: 0, y: 0, width: 1, height: 1, lineWidth: 0, widget: createWidget('card', '组合容器') },
    { id: 'child-image', name: 'rectangle', label: '组合图片', parentId: 'group', x: 0.2, y: 0.35, width: 0.25, height: 0.4, lineWidth: 0, image },
    { id: 'input', name: 'studioWidget', label: '测试输入框', x: 100, y: 500, width: 270, height: 80, lineWidth: 0, widget: createWidget('input', '输入') },
  ]
  const json = JSON.stringify({ schema: 'xutu-studio', version: 1, id: 'keyboard-card', name: '键盘与卡片测试', activePageId: 'p1', pages: [{ id: 'p1', name: '主画布', data: { ...blankData(), width: 1280, height: 720, pens } }] })
  await page.addInitScript(({ key, json }) => {
    localStorage.setItem('xutu-studio.inspector-layout.v2', JSON.stringify({ mode: 'docked' }))
    localStorage.setItem('xutu-studio.appearance.v1', 'light')
    if (!localStorage.getItem(key)) localStorage.setItem(key, json)
  }, { key: projectKey, json })
  await page.goto('/')
  await expect(page.locator('[data-widget-id="card"]')).toBeVisible()
  await page.getByRole('button', { name: '图层面板', exact: true }).click()
}
async function select(page: Page, id: string) {
  if (id === 'group') {
    await page.evaluate(() => { const m = (window as any).meta2d; m.active([m.findOne('group')]); m.render(); m.canvas.externalElements.focus() })
    return
  }
  await page.locator(`[data-layer-id="${id}"] .layer-select`).click()
}
async function rect(page: Page, id: string) {
  return page.evaluate(id => {
    const m = (window as any).meta2d, r = m.findOne(id).calculative.worldRect, s = m.store.data.scale || 1, o = m.store.data.origin
    return { x: (r.x - o.x) / s, y: (r.y - o.y) / s, width: r.width / s, height: r.height / s }
  }, id)
}
async function toolbarFocus(page: Page) {
  await page.getByRole('button', { name: '放大', exact: true }).focus()
}

test('组件、图片及组合方向键微调，工具栏失焦后可继续移动，缩放和撤销一致', async ({ page }) => {
  await setup(page)
  for (const id of ['card', 'image']) {
    await select(page, id)
    const before = await rect(page, id)
    await toolbarFocus(page)
    await page.keyboard.press('ArrowRight')
    await expect.poll(async () => (await rect(page, id)).x).toBeCloseTo(before.x + 1)
    await page.keyboard.press('Shift+ArrowLeft')
    await expect.poll(async () => (await rect(page, id)).x).toBeCloseTo(before.x - 4)
    await page.getByRole('button', { name: '撤销', exact: true }).click()
    await expect.poll(async () => (await rect(page, id)).x).toBeCloseTo(before.x + 1)
    await page.getByRole('button', { name: '重做', exact: true }).click()
    await expect.poll(async () => (await rect(page, id)).x).toBeCloseTo(before.x - 4)
  }
  await select(page, 'group')
  const beforeGroup = await rect(page, 'group'), beforeChild = await rect(page, 'child-image')
  await toolbarFocus(page)
  await page.keyboard.press('Control+ArrowRight')
  await expect.poll(async () => (await rect(page, 'group')).x).toBeCloseTo(beforeGroup.x + 10)
  await expect.poll(async () => (await rect(page, 'child-image')).x).toBeCloseTo(beforeChild.x + 10)
  await select(page, 'image')
  await page.getByRole('button', { name: '放大', exact: true }).click()
  const zoomed = await rect(page, 'image')
  await page.keyboard.press('ArrowLeft')
  await expect.poll(async () => (await rect(page, 'image')).x).toBeCloseTo(zoomed.x - 1)
  await page.keyboard.press('ArrowDown')
  await expect.poll(async () => (await rect(page, 'image')).y).toBeCloseTo(zoomed.y + 1)
})

test('输入框、预览和锁定容器保持正常键盘行为', async ({ page }) => {
  await setup(page)
  await select(page, 'card')
  const before = await rect(page, 'card')
  const title = page.getByRole('textbox', { name: '组件标题', exact: true })
  await title.fill('回路控制')
  await title.press('Home')
  await title.press('ArrowRight')
  await expect.poll(async () => (await rect(page, 'card')).x).toBeCloseTo(before.x)
  expect(await title.evaluate((input: HTMLInputElement) => input.selectionStart)).toBe(1)
  await page.getByLabel('卡片边框样式', { exact: true }).click()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-widget-id="card"]')).toHaveCSS('border-top-style', 'dashed')
  expect((await rect(page, 'card')).x).toBeCloseTo(before.x)
  expect((await rect(page, 'card')).y).toBeCloseTo(before.y)
  await page.evaluate(() => { const m = (window as any).meta2d; m.setValue({ id: 'group', locked: 1 }); m.active([m.findOne('child-image')]); m.canvas.externalElements.focus() })
  const locked = await rect(page, 'child-image')
  await page.keyboard.press('ArrowRight')
  expect((await rect(page, 'child-image')).x).toBeCloseTo(locked.x)
  await page.getByRole('button', { name: '预览', exact: true }).click()
  const input = page.locator('[data-widget-id="input"] input')
  await input.fill('abcd')
  await input.press('Home')
  await input.press('ArrowRight')
  expect(await input.evaluate((field: HTMLInputElement) => field.selectionStart)).toBe(1)
  expect((await rect(page, 'card')).x).toBeCloseTo(before.x)
})

test('卡片外观可编辑、保存恢复，预览保留圆角边框并隐藏容器辅助框', async ({ page }) => {
  await setup(page)
  await select(page, 'card')
  const card = page.locator('[data-widget-id="card"]')
  await expect(card).toHaveCSS('border-top-left-radius', '16px')
  await expect(card).toHaveCSS('border-top-width', '1px')
  expect(await card.evaluate(el => getComputedStyle(el).boxShadow)).not.toBe('none')
  await page.getByRole('textbox', { name: '卡片圆角', exact: true }).fill('28')
  await page.getByRole('textbox', { name: '卡片边框宽度', exact: true }).focus()
  await page.getByRole('textbox', { name: '卡片边框宽度', exact: true }).fill('3')
  await page.getByRole('textbox', { name: '组件名称', exact: true }).focus()
  await page.getByLabel('卡片边框样式', { exact: true }).click()
  await page.locator('.n-base-select-option').filter({ hasText: '虚线' }).click()
  await page.getByLabel('卡片阴影', { exact: true }).click()
  await page.locator('.n-base-select-option').filter({ hasText: '无阴影' }).click()
  await page.getByRole('switch', { name: '卡片标题分割线', exact: true }).click()
  await expect(card).toHaveCSS('border-top-left-radius', '28px')
  await expect(card).toHaveCSS('border-top-width', '3px')
  await expect(card).toHaveCSS('border-top-style', 'dashed')
  await expect(card).toHaveCSS('box-shadow', 'none')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect.poll(() => page.evaluate(key => {
    const project = JSON.parse(localStorage.getItem(key)!)
    return project.pages[0].data.pens.find((p: any) => p.id === 'card').widget.card
  }, projectKey)).toMatchObject({ borderRadius: 28, borderWidth: 3, borderStyle: 'dashed', shadow: 'none', headerDivider: false })
  await page.reload()
  await expect(card).toHaveCSS('border-top-left-radius', '28px')
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect(card).toHaveCSS('border-top-style', 'dashed')
  await expect(card.locator('.n-card-content')).toHaveCSS('border-top-style', 'solid')
  await expect(card.locator('.n-card-content')).toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)')
  await page.screenshot({ path: 'output/editor-card-appearance-check.png' })
})

test('旧卡片配置获得外观默认值，颜色透明度可随项目导入导出', () => {
  const legacy = { ...createWidget('card', '旧卡片'), card: undefined }
  expect(parseWidget(legacy).card).toEqual(createCardSettings())
  const settings = { ...createCardSettings(), borderRadius: 24, borderColor: '#3868a8', backgroundColor: '#ffffff80', shadow: 'medium' as const }
  const config = parseWidget({ ...legacy, card: settings })
  expect(parseWidget(JSON.parse(JSON.stringify(config))).card).toEqual(settings)
  expect(() => parseWidget({ ...legacy, card: { borderRadius: Number.NaN } })).toThrow('有限数字')
})
