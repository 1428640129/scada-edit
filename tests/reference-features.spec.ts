import { test, expect, type Page } from './fixtures'

const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
  'base64',
)
const fixture = { name: '设备图片.png', mimeType: 'image/png', buffer: png }
async function project(page: Page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem('xutu-studio.project.v1')!))
}

test('背景图片和画布颜色随黑夜白天模式切换', async ({ page }) => {
  await page.goto('/')
  await page.locator('.page-tabs').getByRole('button', { name: '空白画布', exact: true }).click()
  if ((await page.locator('html').getAttribute('data-appearance')) === 'dark')
    await page.getByRole('button', { name: '切换到浅色模式', exact: true }).click()
  await page.getByTestId('background-input').setInputFiles(fixture)
  await expect
    .poll(() => page.evaluate(() => (window as any).meta2d.store.data.bkImage))
    .toMatch(/^data:image\/png/)

  const appearance = () =>
    page.evaluate(() => ({
      mode: document.documentElement.dataset.appearance,
      background: (window as any).meta2d.store.data.background,
      shade: getComputedStyle(
        document.querySelector('[data-testid="canvas-background-shade"]') as HTMLElement,
      ).opacity,
    }))
  await expect.poll(appearance).toEqual({ mode: 'light', background: '#ffffff', shade: '0' })
  await page.getByRole('button', { name: '切换到黑夜模式', exact: true }).click()
  await expect.poll(appearance).toEqual({
    mode: 'dark',
    background: '#1e2430',
    shade: '0.58',
  })
  await page.getByRole('button', { name: '切换到浅色模式', exact: true }).click()
  await expect.poll(appearance).toEqual({ mode: 'light', background: '#ffffff', shade: '0' })
})

test('模板创建、尺寸和主题设置、预览限制及配置持久化', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/')
  await page.getByRole('button', { name: '模板面板', exact: true }).click()
  await expect(page.locator('.template-card')).toHaveCount(8)
  await page.getByRole('button', { name: '使用模板 两侧信息栏', exact: true }).click()
  await expect(page.locator('.page-tabs button.active')).toContainText('两侧信息栏')
  await expect(page.getByRole('textbox', { name: '画布宽度', exact: true })).toHaveValue('1920')
  await page.screenshot({ path: 'test-results/reference-workbench.png', fullPage: true })
  await page.getByRole('textbox', { name: '画布宽度', exact: true }).fill('1600')
  await page.getByRole('textbox', { name: '画布高度', exact: true }).fill('900')
  await page.getByRole('textbox', { name: '画布名称', exact: true }).click()
  await expect(page.locator('.canvas-caption')).toContainText('1600 × 900')
  await page.locator('.fit-radios .n-radio').filter({ hasText: '宽度铺满' }).click()
  await page.getByRole('button', { name: '切换标尺', exact: true }).click()
  await page.getByRole('button', { name: '保存', exact: true }).click()
  const saved = await project(page)
  expect(saved.pages).toHaveLength(3)
  expect(saved.pages[2].settings).toMatchObject({
    width: 1600,
    height: 900,
    theme: 'dark',
    ruler: false,
    previewFit: 'width',
    previewPan: false,
    previewZoom: false,
  })
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect(page.getByRole('button', { name: '放大', exact: true })).toBeDisabled()
  const preview = await page.evaluate(() => {
    const m = (window as any).meta2d
    return {
      scale: m.store.data.scale,
      width: m.canvas.externalElements.clientWidth,
      options: m.getOptions(),
    }
  })
  expect(preview.scale).toBeCloseTo((preview.width - 48) / 1600, 2)
  expect(preview.options.disableTranslate).toBe(true)
  expect(preview.options.disableScale).toBe(true)
  await page.getByRole('button', { name: '返回编辑', exact: true }).click()
  await page.reload()
  await expect(page.getByRole('textbox', { name: '画布宽度', exact: true })).toHaveValue('1600')
  await expect(page.getByRole('radio', { name: '宽度铺满', exact: true })).toBeChecked()
  await page.getByRole('button', { name: '模板面板', exact: true }).click()
  expect(errors).toEqual([])
})

test('两侧信息栏的中央区域拆为等高顶部和剩余主区域', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: '模板面板', exact: true }).click()
  await page.getByRole('button', { name: '使用模板 两侧信息栏', exact: true }).click()
  await expect(page.locator('.page-tabs button.active')).toContainText('两侧信息栏')

  const regions = await page.evaluate(() => {
    const pens = (window as any).meta2d.store.data.pens
    return pens
      .filter((pen: any) => pen.label?.startsWith('内容区域'))
      .map((pen: any) => ({
        label: pen.label,
        x: pen.calculative.worldRect.x,
        y: pen.calculative.worldRect.y,
        width: pen.calculative.worldRect.width,
        height: pen.calculative.worldRect.height,
      }))
  })
  expect(regions).toHaveLength(8)
  expect(regions[3]!.height).toBeCloseTo(regions[0]!.height, 4)
  expect(regions[4]!.y).toBeGreaterThan(regions[3]!.y + regions[3]!.height)
  expect(regions[4]!.x).toBeCloseTo(regions[3]!.x, 4)
  expect(regions[4]!.width).toBeCloseTo(regions[3]!.width, 4)
  expect(regions[4]!.y + regions[4]!.height).toBeCloseTo(
    regions[2]!.y + regions[2]!.height,
    4,
  )
})

test('图片素材与背景可保存、重新导入，切换画布不串图', async ({ page }) => {
  await page.route('**/api/resourceClassification/list?**', (route) =>
    route.fulfill({ json: { code: 200, rows: [] } }),
  )
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/')
  await page.locator('.page-tabs').getByRole('button', { name: '空白画布', exact: true }).click()
  await page.getByTestId('background-input').setInputFiles(fixture)
  await expect(page.getByAltText('当前画布背景')).toBeVisible()
  await expect(page.getByRole('button', { name: '设备面板', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: '素材面板', exact: true }).click()
  await page.getByRole('button', { name: '我的素材', exact: true }).click()
  await page.getByTestId('asset-input').setInputFiles(fixture)
  await expect(
    page.getByRole('button', { name: '添加图片 设备图片.png', exact: true }),
  ).toBeVisible()
  await page.getByRole('button', { name: '系统素材', exact: true }).click()
  await expect(page.getByRole('button', { name: '展开全部素材分类', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '我的素材', exact: true }).click()
  await page.getByRole('textbox', { name: '搜索我的素材', exact: true }).fill('设备图片')
  await page.getByRole('button', { name: '添加图片 设备图片.png', exact: true }).click()
  await expect(page.locator('.statusbar')).toContainText('1 个图形')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  const before = await project(page)
  expect(before.assets).toHaveLength(1)
  expect(before.pages[1].data.bkImage).toMatch(/^data:image\/png/)
  expect(before.pages[1].data.pens[0].image).toBe(before.assets[0].dataUrl)
  await page.locator('.page-tabs').getByRole('button', { name: '设备总览', exact: true }).click()
  await expect(page.getByAltText('当前画布背景')).toHaveCount(0)
  await page.locator('.page-tabs').getByRole('button', { name: '空白画布', exact: true }).click()
  await expect(page.getByAltText('当前画布背景')).toBeVisible()
  await page.reload()
  await expect(page.getByAltText('当前画布背景')).toBeVisible()
  await page.locator('input[accept=".json,application/json"]').setInputFiles({
    name: 'backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(before)),
  })
  await page.getByRole('button', { name: '打开项目', exact: true }).click()
  await expect(page.getByAltText('当前画布背景')).toBeVisible()
  await page.getByRole('button', { name: '移除背景图片', exact: true }).click()
  await expect(page.getByAltText('当前画布背景')).toHaveCount(0)
  await page.getByRole('button', { name: '保存', exact: true }).click()
  const after = await project(page)
  expect(after.pages[1].data.bkImage).toBeFalsy()
  expect(after.pages[1].data.pens[0].image).toBe(before.assets[0].dataUrl)
  await page.getByRole('button', { name: '素材面板', exact: true }).click()
  await page.getByRole('button', { name: '我的素材', exact: true }).click()
  const image = page.getByRole('button', { name: '添加图片 设备图片.png', exact: true })
  await expect(image).toBeVisible()
  await image.dragTo(page.getByTestId('meta2d-canvas'), { targetPosition: { x: 320, y: 260 } })
  await expect(page.locator('.statusbar')).toContainText('2 个图形')
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect(image).toBeDisabled()
  await expect(image).toHaveAttribute('draggable', 'false')
  await expect(page.getByRole('button', { name: '上传图片素材', exact: true })).toBeDisabled()
  await expect(
    page.getByRole('button', { name: '删除素材 设备图片.png', exact: true }),
  ).toBeDisabled()
  await page.getByRole('button', { name: '返回编辑', exact: true }).click()
  await page.getByRole('button', { name: '删除素材 设备图片.png', exact: true }).click()
  await expect(image).toHaveCount(0)
  await page.getByRole('button', { name: '保存', exact: true }).click()
  const removed = await project(page)
  expect(removed.assets).toHaveLength(0)
  expect(removed.pages[1].data.pens).toHaveLength(2)
  expect(
    removed.pages[1].data.pens.every((pen: any) => pen.image === before.assets[0].dataUrl),
  ).toBe(true)

  expect(errors).toEqual([])
})
