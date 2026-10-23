import { test, expect, type Page } from './fixtures'
import { readFile } from 'node:fs/promises'

async function blank(page: Page) {
  await page.addInitScript(() =>
    localStorage.setItem('xutu-studio.inspector-layout.v2', JSON.stringify({ mode: 'docked' })),
  )
  await page.goto('/')
  await page.locator('.page-tabs').getByRole('button', { name: '空白画布', exact: true }).click()
}
async function add(page: Page, label: string) {
  await page.getByRole('textbox', { name: '搜索资源' }).fill(label)
  await page.getByRole('button', { name: '添加' + label, exact: true }).click()
  await expect(page.getByRole('textbox', { name: '组件标题', exact: true })).toHaveValue(label)
}
const widget = (page: Page, kind: string) => page.locator('[data-widget-kind="' + kind + '"]')

test('表单与面板可配置、预览交互，设计默认值可保存导入', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await blank(page)
  await add(page, '文本输入框')
  await page.getByRole('textbox', { name: '组件默认值', exact: true }).fill('设计默认值')
  await page.getByRole('textbox', { name: '组件名称', exact: true }).click()
  for (const name of ['下拉选择框', '选项卡', '表格', '卡片']) await add(page, name)
  await page.getByRole('textbox', { name: '组件内容', exact: true }).fill('自定义卡片内容')
  await page.getByRole('textbox', { name: '组件名称', exact: true }).click()
  await page.evaluate(() => {
    const m = (window as any).meta2d
    m.store.data.pens.forEach((p: any, i: number) =>
      m.setValue(
        {
          id: p.id,
          x: 50 + (i % 3) * 590,
          y: 45 + Math.floor(i / 3) * 380,
          width: 550,
          height: ['input', 'select'].includes(p.widget.kind) ? 110 : 330,
        },
        { history: false, doEvent: true },
      ),
    )
    m.render()
  })
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await widget(page, 'input').getByRole('textbox').fill('仅预览输入')
  await widget(page, 'select').locator('.n-select').click()
  await page.getByText('选项二', { exact: true }).click()
  await expect(widget(page, 'select')).toContainText('选项二')
  await widget(page, 'tabs').getByText('详情', { exact: true }).click()
  await expect(widget(page, 'tabs')).toContainText('这里显示详细信息')
  await widget(page, 'table').locator('.n-pagination-item--button').last().click()
  await expect(widget(page, 'table').locator('.n-data-table-tbody')).toContainText('设备 F')
  await expect(widget(page, 'card')).toContainText('自定义卡片内容')
  await page.getByRole('button', { name: '切换到浅色模式', exact: true }).click()
  await expect(widget(page, 'input').getByRole('textbox')).toHaveValue('仅预览输入')
  await expect(widget(page, 'input')).not.toHaveClass(/widget-dark/)
  await page.getByRole('button', { name: '返回编辑', exact: true }).click()
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.reload()
  await expect(page.locator('.studio-widget-host')).toHaveCount(5)
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect(widget(page, 'input').getByRole('textbox')).toHaveValue('设计默认值')
  await expect(widget(page, 'select')).toContainText('选项一')
  await page.getByRole('button', { name: '返回编辑', exact: true }).click()
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出', exact: true }).click()
  const download = await downloadPromise
  const backup = await readFile((await download.path())!, 'utf8')
  const project = JSON.parse(backup)
  expect(project.pages[1].data.pens.map((p: any) => p.widget.kind)).toEqual([
    'input',
    'select',
    'tabs',
    'table',
    'card',
  ])
  expect(project.pages[1].data.pens[0].widget.value).toBe('设计默认值')
  await page.getByRole('button', { name: '新增画布', exact: true }).click()
  await expect(page.locator('.studio-widget-host')).toHaveCount(0)
  await page.locator('input[accept=".json,application/json"]').setInputFiles({
    name: 'widgets.json',
    mimeType: 'application/json',
    buffer: Buffer.from(backup),
  })
  await page.getByRole('button', { name: '打开项目', exact: true }).click()
  await expect(page.locator('.studio-widget-host')).toHaveCount(5)
  expect(errors).toEqual([])
})

test('组件随拖动缩放更新，复制撤销和切换页面清理实例', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await blank(page)
  await add(page, '卡片')
  const host = page.locator('.studio-widget-host')
  const before = (await host.boundingBox())!
  await page.mouse.move(before.x + before.width / 2, before.y + before.height / 2)
  await page.mouse.down()
  await page.mouse.move(before.x + before.width / 2 + 55, before.y + before.height / 2 + 30, {
    steps: 6,
  })
  await page.mouse.up()
  await expect.poll(async () => (await host.boundingBox())!.x).toBeGreaterThan(before.x + 35)
  const moved = (await host.boundingBox())!
  await page.getByRole('button', { name: '放大', exact: true }).click()
  await expect.poll(async () => (await host.boundingBox())!.width).toBeGreaterThan(moved.width)
  await page.getByRole('textbox', { name: '宽度', exact: true }).fill('450')
  await page.getByRole('textbox', { name: '组件名称', exact: true }).click()
  const size = await page.evaluate(() => {
    const m = (window as any).meta2d,
      p = m.store.data.pens[0]
    return {
      logical: m.getPenRect(p).width,
      dom: document.querySelector('.studio-widget-host')!.getBoundingClientRect().width,
      scale: m.store.data.scale,
    }
  })
  expect(size.logical).toBeCloseTo(450)
  await expect.poll(async () => (await host.boundingBox())!.width).toBeCloseTo(450 * size.scale)
  await page.getByRole('button', { name: '复制图形', exact: true }).click()
  await expect(host).toHaveCount(2)
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  await expect(host).toHaveCount(1)
  await page.getByRole('button', { name: '重做', exact: true }).click()
  await expect(host).toHaveCount(2)
  await page.getByRole('button', { name: '删除图形', exact: true }).click()
  await expect(host).toHaveCount(1)
  await page.locator('.page-tabs').getByRole('button', { name: '设备总览', exact: true }).click()
  await expect(host).toHaveCount(0)
  await page.locator('.page-tabs').getByRole('button', { name: '空白画布', exact: true }).click()
  await expect(host).toHaveCount(1)
  expect(errors).toEqual([])
})

test('组件可拖入卡片容器并随卡片移动、删除和保存', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await blank(page)
  await page.getByRole('textbox', { name: '搜索资源' }).fill('卡片')
  await page.getByRole('button', { name: '添加卡片', exact: true }).click()

  const canvas = page.getByTestId('meta2d-canvas')
  const card = widget(page, 'card')
  await expect(card).toBeVisible()
  const canvasBox = (await canvas.boundingBox())!
  const cardBox = (await card.boundingBox())!
  await page.getByRole('textbox', { name: '搜索资源' }).fill('指标卡')
  await page.getByRole('button', { name: '添加指标卡', exact: true }).dragTo(canvas, {
    targetPosition: {
      x: cardBox.x + cardBox.width / 2 - canvasBox.x,
      y: cardBox.y + cardBox.height * 0.62 - canvasBox.y,
    },
  })

  const statistic = widget(page, 'statistic')
  await expect(statistic).toBeVisible()
  const hierarchy = await page.evaluate(() => {
    const pens = (window as any).meta2d.store.data.pens
    const parent = pens.find((pen: any) => pen.widget?.kind === 'card')
    const child = pens.find((pen: any) => pen.widget?.kind === 'statistic')
    return {
      parentId: child.parentId,
      parentChildren: parent.children,
      childId: child.id,
      rect: { x: child.x, y: child.y, width: child.width, height: child.height },
    }
  })
  expect(hierarchy.parentId).toBeTruthy()
  expect(hierarchy.parentChildren).toContain(hierarchy.childId)
  expect(hierarchy.rect.x).toBeGreaterThanOrEqual(0)
  expect(hierarchy.rect.y).toBeGreaterThan(0)
  expect(hierarchy.rect.x + hierarchy.rect.width).toBeLessThanOrEqual(1)
  expect(hierarchy.rect.y + hierarchy.rect.height).toBeLessThanOrEqual(1)

  const beforeCard = (await card.boundingBox())!
  const beforeChild = (await statistic.boundingBox())!
  await page.mouse.move(beforeCard.x + 24, beforeCard.y + 18)
  await page.mouse.down()
  await page.mouse.move(beforeCard.x + 74, beforeCard.y + 48, { steps: 6 })
  await page.mouse.up()
  await expect.poll(async () => (await card.boundingBox())!.x - beforeCard.x).toBeGreaterThan(35)
  const afterCard = (await card.boundingBox())!
  const afterChild = (await statistic.boundingBox())!
  expect(afterChild.x - beforeChild.x).toBeCloseTo(afterCard.x - beforeCard.x, 0)
  expect(afterChild.y - beforeChild.y).toBeCloseTo(afterCard.y - beforeCard.y, 0)

  await page.getByRole('button', { name: '删除图形', exact: true }).click()
  await expect(page.locator('.studio-widget-host')).toHaveCount(0)
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  await expect(page.locator('.studio-widget-host')).toHaveCount(2)
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.reload()
  await expect(page.locator('.studio-widget-host')).toHaveCount(2)
  expect(
    await page.evaluate(() => {
      const pens = (window as any).meta2d.store.data.pens
      const parent = pens.find((pen: any) => pen.widget?.kind === 'card')
      const child = pens.find((pen: any) => pen.widget?.kind === 'statistic')
      return child.parentId === parent.id && parent.children.includes(child.id)
    }),
  ).toBe(true)
  expect(errors).toEqual([])
})

test('28 种图表预设均可渲染，数据编辑校验并持久化', async ({ page }) => {
  test.setTimeout(90_000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await blank(page)
  await page.getByRole('button', { name: '图表面板', exact: true }).click()
  const names = await page.locator('.symbol-card').allTextContents()
  expect(names).toHaveLength(28)
  for (const label of names.map((n) => n.trim())) {
    await add(page, label)
    if (label === '能耗表') {
      await expect(page.getByTestId('energy-table')).toBeVisible()
      await page.getByRole('button', { name: '删除图形', exact: true }).click()
      continue
    }
    await expect(page.locator('[data-testid="chart-renderer"] svg')).toBeVisible()
    await expect
      .poll(() => page.locator('[data-testid="chart-renderer"] svg path').count())
      .toBeGreaterThan(0)
    await expect(page.locator('.widget-chart-error')).toHaveCount(0)
    await page.getByRole('button', { name: '删除图形', exact: true }).click()
    await expect(page.locator('.studio-widget-host')).toHaveCount(0)
  }
  await add(page, '基础折线图')
  await page.getByRole('button', { name: '编辑图表数据', exact: true }).click()
  const input = page.getByRole('textbox', { name: '图表数据 JSON', exact: true })
  await input.fill(
    JSON.stringify({ categories: ['早班'], series: [{ name: '产量', values: ['错误'] }] }),
  )
  await page.getByRole('button', { name: '应用数据', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('有限数字')
  await input.fill(
    JSON.stringify({
      categories: ['早班', '中班', '晚班'],
      series: [{ name: '产量', values: [10, 25, 18] }],
    }),
  )
  await page.getByRole('button', { name: '应用数据', exact: true }).click()
  await expect(page.locator('[data-testid="chart-renderer"]')).toContainText('早班')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.reload()
  await expect(page.locator('[data-testid="chart-renderer"]')).toContainText('产量')
  await expect(page.locator('[data-testid="chart-renderer"]')).toContainText('中班')
  await expect(page.locator('.widget-chart-error')).toHaveCount(0)
  expect(errors).toEqual([])
})

test('其余表单控件在预览中可用，日期时间和颜色弹层正常打开', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await blank(page)
  for (const label of [
    '数字输入框',
    '密码输入框',
    '多行输入框',
    '多选下拉框',
    '单选框',
    '多选框',
    '开关',
    '滑块',
    '日期选择器',
    '时间选择器',
    '颜色选择器',
    '按钮',
  ])
    await add(page, label)
  await page.evaluate(() => {
    const m = (window as any).meta2d
    m.store.data.pens.forEach((p: any, i: number) =>
      m.setValue(
        {
          id: p.id,
          x: 45 + (i % 4) * 460,
          y: 45 + Math.floor(i / 4) * 220,
          width: 420,
          height: 160,
        },
        { history: false, doEvent: true },
      ),
    )
    m.render()
  })
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await widget(page, 'number').getByRole('textbox').fill('75')
  await widget(page, 'password').locator('input').fill('preview-password')
  await widget(page, 'textarea').getByRole('textbox').fill('多行测试内容')
  await widget(page, 'multiselect').locator('.n-select').click()
  await page.locator('.n-base-select-option').filter({ hasText: '选项二' }).click()
  await page.locator('.brand').click()
  await expect(widget(page, 'multiselect')).toContainText('选项二')
  await widget(page, 'radio').getByText('选项二', { exact: true }).click()
  await expect(
    widget(page, 'radio').getByRole('radio', { name: '选项二', exact: true }),
  ).toBeChecked()
  await widget(page, 'checkbox').getByText('选项二', { exact: true }).click()
  await expect(
    widget(page, 'checkbox').getByRole('checkbox', { name: '选项二', exact: true }),
  ).toBeChecked()
  await widget(page, 'switch').getByRole('switch').click()
  await expect(widget(page, 'switch').getByRole('switch')).not.toBeChecked()
  await widget(page, 'date').locator('input').click()
  await expect(page.locator('.n-date-panel')).toBeVisible()
  await page.locator('.brand').click()
  await widget(page, 'time').locator('input').click()
  await expect(page.locator('.n-time-picker-panel')).toBeVisible()
  await page.locator('.brand').click()
  await widget(page, 'color').locator('.n-color-picker').click()
  await expect(page.locator('.n-color-picker-panel')).toBeVisible()
  await page.locator('.brand').click()
  await widget(page, 'button').getByRole('button').click()
  await expect(widget(page, 'button')).toContainText('已触发')
  await expect(widget(page, 'number').getByRole('textbox')).toHaveValue('75')
  await expect(widget(page, 'textarea').getByRole('textbox')).toHaveValue('多行测试内容')
  expect(errors).toEqual([])
})
