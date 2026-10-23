import { test, expect } from './fixtures'
import { readFile } from 'node:fs/promises'

async function doubleClickSelected(page: import('@playwright/test').Page) {
  const point = await page.evaluate(() => {
    const meta2d = (window as any).meta2d
    const pen = meta2d.store.active?.[0]
    const rect = pen?.calculative?.worldRect
    if (!rect) throw new Error('没有选中的组件')
    const bounds = meta2d.canvas.externalElements.getBoundingClientRect()
    return {
      x: bounds.left + (meta2d.store.data.x || 0) + rect.x + rect.width / 2,
      y: bounds.top + (meta2d.store.data.y || 0) + rect.y + rect.height / 2,
    }
  })
  await page.mouse.dblclick(point.x, point.y, { button: 'left' })
}

test('3D 模型库可拖入、配置、预览旋转缩放并保存', async ({ page }) => {
  test.setTimeout(90_000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  await expect(page.getByRole('textbox', { name: '项目名称', exact: true })).toHaveCount(0)
  await expect(page.locator('.save-state')).toHaveCount(0)
  await page.locator('.page-tabs').getByRole('button', { name: '空白画布', exact: true }).click()
  await page.getByRole('button', { name: '3D模型面板', exact: true }).click()
  await expect(page.locator('.model-card')).toHaveCount(8)
  const search = page.getByRole('textbox', { name: '搜索3D模型', exact: true })
  await search.fill('工业')
  await expect(page.locator('.model-card')).toHaveCount(2)
  await search.fill('不存在的模型')
  await expect(page.locator('.model-library')).toContainText('没有匹配的 3D 模型')
  await search.fill('')
  const viewer = page.locator('.model-viewer')
  const canvas = page.getByTestId('model-renderer').locator('canvas')
  for (const [label, kind] of [
    ['工业厂房', 'factory'],
    ['校园建筑群', 'campus'],
    ['冷水机组', 'hvac'],
  ]) {
    await page.getByRole('button', { name: '添加3D模型 ' + label, exact: true }).click()
    await expect(viewer).toHaveAttribute('data-model-kind', kind!)
    await expect(viewer).toHaveAttribute('data-ready', 'true')
    await expect(canvas).toHaveAttribute('data-engine', /three.js/)
    await expect(page.locator('.model-error')).toHaveCount(0)
    await page.getByRole('button', { name: '删除图形', exact: true }).click()
    await expect(viewer).toHaveCount(0)
  }
  await page
    .getByRole('button', { name: '添加3D模型 楼宇建筑', exact: true })
    .dragTo(page.getByTestId('meta2d-canvas'), { targetPosition: { x: 380, y: 300 } })
  await expect(viewer).toHaveAttribute('data-ready', 'true')
  await doubleClickSelected(page)
  await page.getByRole('switch', { name: '模型地面网格', exact: true }).click()
  await expect(page.getByRole('switch', { name: '模型地面网格', exact: true })).not.toBeChecked()
  await page.keyboard.press('Escape')
  await page.locator('.n-dialog').getByRole('button', { name: '确认关闭', exact: true }).click()
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect(page.getByRole('button', { name: '添加3D模型 楼宇建筑', exact: true })).toHaveCount(0)
  const original = await canvas.screenshot()
  const box = (await canvas.boundingBox())!
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 65, box.y + box.height / 2 + 20, { steps: 8 })
  await page.mouse.up()
  await expect.poll(async () => (await canvas.screenshot()).equals(original)).toBe(false)
  const rotated = await canvas.screenshot()
  await page.mouse.wheel(0, -160)
  await expect.poll(async () => (await canvas.screenshot()).equals(rotated)).toBe(false)
  const zoomed = await canvas.screenshot()
  await page.getByRole('button', { name: '重置模型视角', exact: true }).click()
  await expect.poll(async () => (await canvas.screenshot()).equals(zoomed)).toBe(false)
  await page.getByRole('button', { name: '返回编辑', exact: true }).click()
  // Editing the model also exercises automatic persistence without pressing Save.
  await expect
    .poll(() =>
      page.evaluate(() => {
        const project = JSON.parse(localStorage.getItem('xutu-studio.project.v1')!)
        return project.pages.find((p: any) => p.id === project.activePageId).data.pens[0].widget
          .model
      }),
    )
    .toEqual({ kind: 'building', view: 'perspective', autoRotate: false, showGrid: false })
  await page.reload()
  await expect(viewer).toHaveAttribute('data-model-kind', 'building')
  await expect(viewer).toHaveAttribute('data-ready', 'true')
  await page.locator('.page-tabs').getByRole('button', { name: '设备总览', exact: true }).click()
  await expect(viewer).toHaveCount(0)
  await page.locator('.page-tabs').getByRole('button', { name: '空白画布', exact: true }).click()
  await expect(viewer).toHaveAttribute('data-ready', 'true')
  expect(errors).toEqual([])
})

test('顶部昼夜模式同步场景画布、图元与组件主题', async ({ page }) => {
  await page.goto('/')
  if ((await page.locator('html').getAttribute('data-appearance')) === 'dark')
    await page.getByRole('button', { name: '切换到浅色模式', exact: true }).click()
  await page.getByRole('button', { name: '场景面板', exact: true }).click()
  await page.locator('.scene-filters').getByRole('button', { name: '智慧楼控', exact: true }).click()
  await page.getByRole('button', { name: '使用场景 智慧楼控', exact: true }).click()

  const themeState = () =>
    page.evaluate(() => {
      const meta2d = (window as any).meta2d
      const title = meta2d.store.data.pens.find((pen: any) => pen.label === '场景标题')
      return {
        background: meta2d.store.data.background,
        titleColor: title.textColor,
      }
    })

  await expect.poll(themeState).toEqual({ background: '#e8f1f7', titleColor: '#17324d' })
  await expect(page.locator('[data-widget-kind="model3d"]')).not.toHaveClass(/widget-dark/)
  const modelCanvas = page.getByTestId('model-renderer').locator('canvas')
  const lightPixels = await modelCanvas.screenshot()

  await page.getByRole('button', { name: '切换到黑夜模式', exact: true }).click()
  await expect.poll(themeState).toEqual({ background: '#07131f', titleColor: '#e6f4ff' })
  await expect(page.locator('[data-widget-kind="model3d"]')).toHaveClass(/widget-dark/)
  await expect.poll(async () => (await modelCanvas.screenshot()).equals(lightPixels)).toBe(false)
  const darkPixels = await modelCanvas.screenshot()
  await expect(page.getByTestId('canvas-theme')).toContainText('跟随界面')

  await page.getByRole('button', { name: '切换到浅色模式', exact: true }).click()
  await expect.poll(themeState).toEqual({ background: '#e8f1f7', titleColor: '#17324d' })
  await expect(page.locator('[data-widget-kind="model3d"]')).not.toHaveClass(/widget-dark/)
  await expect.poll(async () => (await modelCanvas.screenshot()).equals(darkPixels)).toBe(false)
})

test('四类场景生成完整独立画布，主题、图表与模型导入后保留', async ({ page }) => {
  test.setTimeout(90_000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  await page.getByRole('button', { name: '场景面板', exact: true }).click()
  await expect(page.locator('.scene-card')).toHaveCount(4)
  await expect(page.locator('.scene-layout-switch').getByRole('button')).toHaveCount(4)
  const scenes = [
    ['智慧楼控', 'building'],
    ['智慧工厂', 'factory'],
    ['智慧校园', 'campus'],
    ['暖通系统', 'hvac'],
  ]
  const layouts = [
    ['横向总览', '横向总览'],
    ['中心聚焦', '中心聚焦'],
    ['全景分析', '全景分析'],
    ['工艺监控', '工艺监控'],
  ]
  const modelLayouts: string[] = []
  for (const [index, [label, kind]] of scenes.entries()) {
    await page.locator('.scene-filters').getByRole('button', { name: label, exact: true }).click()
    await expect(page.locator('.scene-card')).toHaveCount(1)
    if (index === 2)
      await page.getByRole('button', { name: '切换到浅色模式', exact: true }).click()
    const [layoutLabel, layoutName] = layouts[index]!
    const layoutButton = page
      .locator('.scene-layout-switch')
      .getByRole('button', { name: layoutLabel!, exact: true })
    await layoutButton.click()
    await expect(layoutButton).toHaveAttribute('aria-pressed', 'true')
    await page.getByRole('button', { name: '使用场景 ' + label, exact: true }).click()
    await expect(page.locator('.page-tabs button.active')).toContainText(`${label} · ${layoutName}`)
    await expect(page.locator('.model-viewer')).toHaveCount(1)
    await expect(page.locator('.model-viewer')).toHaveAttribute('data-model-kind', kind!)
    await expect(page.locator('.model-viewer')).toHaveAttribute('data-ready', 'true')
    await expect(page.locator('.model-error')).toHaveCount(0)
    await expect(page.locator('[data-widget-kind="chart"] svg')).toHaveCount(4)
    await expect(page.locator('[data-widget-kind="statistic"]')).toHaveCount(0)
    await expect(page.locator('[data-widget-kind="table"] .n-data-table-tbody tr')).toHaveCount(5)
    await expect(page.locator('[data-widget-kind="list"]')).toHaveCount(3)
    await expect(page.locator('[data-widget-kind="list"]').nth(0).locator('.widget-list li')).toHaveCount(3)
    await expect(page.locator('[data-widget-kind="list"]').nth(1).locator('.widget-list li')).toHaveCount(3)
    await expect(page.locator('[data-widget-kind="list"]').nth(2).locator('.widget-list li')).toHaveCount(4)
    const placement = await page.evaluate(() => {
      const widgets = [...document.querySelectorAll<HTMLElement>('[data-widget-kind]')]
      const box = (element: HTMLElement) => {
        const rect = element.getBoundingClientRect()
        return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom }
      }
      const boxes = widgets.map(box)
      const overlaps: [number, number][] = []
      boxes.forEach((current, currentIndex) => {
        boxes.slice(currentIndex + 1).forEach((other, offset) => {
          if (
            current.left < other.right - 1 &&
            current.right > other.left + 1 &&
            current.top < other.bottom - 1 &&
            current.bottom > other.top + 1
          )
            overlaps.push([currentIndex, currentIndex + offset + 1])
        })
      })
      const meta2d = (window as any).meta2d
      const widgetPens = meta2d.store.data.pens.filter((pen: any) => pen.widget)
      const model = widgetPens.find((pen: any) => pen.widget.kind === 'model3d')
      return {
        overlaps,
        modelLayout: [model.x, model.y, model.width, model.height].join(':'),
        outOfBounds: widgetPens.filter(
          (pen: any) =>
            pen.x < 0 ||
            pen.y < 0 ||
            pen.x + pen.width > meta2d.store.data.width ||
            pen.y + pen.height > meta2d.store.data.height,
        ).length,
      }
    })
    modelLayouts.push(placement.modelLayout)
    expect(placement.overlaps).toEqual([])
    expect(placement.outOfBounds).toBe(0)
    await expect(page.locator('[data-widget-kind="model3d"]')).toHaveClass(
      index < 2 ? /widget-dark/ : /^(?!.*widget-dark).*$/,
    )
    await expect
      .poll(() =>
        page.evaluate(() => {
          const meta2d = (window as any).meta2d
          return [meta2d.store.data.width, meta2d.store.data.height]
        }),
      )
      .toEqual([1920, 1080])
  }
  expect(new Set(modelLayouts).size).toBe(scenes.length)
  await page.getByRole('button', { name: '保存', exact: true }).click()
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出', exact: true }).click()
  const backup = await readFile((await (await downloadPromise).path())!, 'utf8')
  const project = JSON.parse(backup)
  expect(project.pages).toHaveLength(6)
  expect(
    new Set(project.pages.flatMap((p: any) => p.data.pens.map((pen: any) => pen.id))).size,
  ).toBe(project.pages.reduce((n: number, p: any) => n + p.data.pens.length, 0))
  project.pages.slice(2).forEach((p: any, i: number) => {
    expect(p.settings).toMatchObject({
      width: 1920,
      height: 1080,
      theme: i === 0 ? 'dark' : 'light',
      followAppearance: true,
    })
    expect(p.data.pens.find((pen: any) => pen.widget?.kind === 'model3d').widget.model.kind).toBe(
      scenes[i]![1],
    )
  })
  await page.locator('.page-tabs').getByRole('button', { name: '新增画布', exact: true }).click()
  await expect(page.locator('.model-viewer')).toHaveCount(0)
  await page.locator('input[accept=".json,application/json"]').setInputFiles({
    name: 'scenes.json',
    mimeType: 'application/json',
    buffer: Buffer.from(backup),
  })
  await page.getByRole('button', { name: '打开项目', exact: true }).click()
  await expect(page.locator('.model-viewer')).toHaveAttribute('data-model-kind', 'hvac')
  await expect(page.locator('.model-viewer')).toHaveAttribute('data-ready', 'true')
  await page.reload()
  await expect(page.locator('.model-viewer')).toHaveAttribute('data-model-kind', 'hvac')
  await expect(page.locator('.model-viewer')).toHaveAttribute('data-ready', 'true')
  await page
    .locator('.page-tabs')
    .getByRole('button', { name: '智慧楼控 · 横向总览', exact: true })
    .click()
  await expect(page.locator('.model-viewer')).toHaveAttribute('data-model-kind', 'building')
  await expect(page.locator('.model-viewer')).toHaveAttribute('data-ready', 'true')
  await expect
    .poll(() =>
      page.evaluate(() => {
        const meta2d = (window as any).meta2d
        const title = meta2d.store.data.pens.find((pen: any) => pen.label === '场景标题')
        return { background: meta2d.store.data.background, titleColor: title.textColor }
      }),
    )
    .toEqual({ background: '#e8f1f7', titleColor: '#17324d' })
  await page.getByRole('button', { name: '组件面板', exact: true }).click()
  await expect(page.locator('.library .symbol-card')).toHaveCount(29)
  expect(errors).toEqual([])
})
