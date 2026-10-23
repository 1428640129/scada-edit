import { createWidget } from '../src/core/widgets'
import { createEventRule } from '../src/core/behaviors'
import { test, expect, type Page } from './fixtures'
import { blankData } from '../src/core/demo'
import { parseProject } from '../src/core/project'
import type { StudioPen } from '../src/core/types'

const key = 'xutu-studio.project.v1'
const shape = (id: string, background: string): StudioPen => ({
  id,
  name: 'rectangle',
  label: id,
  x: 500,
  y: 300,
  width: 360,
  height: 220,
  background,
  lineWidth: 0,
  text: '',
})
function fixture(pens: StudioPen[] = [shape('红色组件', '#ff0000'), shape('蓝色组件', '#0000ff')]) {
  return {
    schema: 'xutu-studio',
    version: 1,
    id: 'layer-test',
    name: '叠放测试',
    activePageId: 'p1',
    pages: [
      { id: 'p1', name: '主画布', data: { ...blankData(), pens } },
      { id: 'p2', name: '第二画布', data: blankData() },
    ],
  }
}
async function setup(page: Page, pens?: StudioPen[]) {
  await page.addInitScript(
    ({ key, json }) => {
      localStorage.setItem('xutu-studio.appearance.v1', 'light')
      if (!localStorage.getItem(key)) localStorage.setItem(key, json)
    },
    { key, json: JSON.stringify(fixture(pens)) },
  )
  await page.goto('/')
  await page.getByRole('button', { name: '图层面板', exact: true }).click()
}
const row = (page: Page, id: string) => page.locator('[data-layer-id="' + id + '"]')
async function data(page: Page) {
  return page.evaluate(() => (window as any).meta2d.data().pens)
}
async function point(page: Page, id: string, x = 0.8, y = 0.8) {
  return page.evaluate(
    ({ id, x, y }) => {
      const m = (window as any).meta2d,
        r = m.findOne(id).calculative.worldRect,
        b = m.canvas.externalElements.getBoundingClientRect()
      return {
        x: b.left + (m.store.data.x || 0) + r.x + r.width * x,
        y: b.top + (m.store.data.y || 0) + r.y + r.height * y,
      }
    },
    { id, x, y },
  )
}
async function pixel(page: Page, id: string) {
  const at = await point(page, id)
  const png = await page.screenshot()
  return page.evaluate(
    async ({ bytes, at }) => {
      const image = await createImageBitmap(
        new Blob([Uint8Array.from(bytes)], { type: 'image/png' }),
      )
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const ctx = canvas.getContext('2d')!
      ctx.drawImage(image, 0, 0)
      const value = Array.from(
        ctx.getImageData(Math.round(at.x), Math.round(at.y), 1, 1).data,
      ).slice(0, 3)
      image.close()
      return value
    },
    { bytes: Array.from(png), at },
  )
}
async function drag(
  page: Page,
  source: string,
  target: string,
  placement: 'before' | 'after' = 'before',
) {
  const b = (await row(page, target).boundingBox())!
  await row(page, source).dragTo(row(page, target), {
    targetPosition: { x: 90, y: placement === 'before' ? 3 : b.height - 3 },
  })
}
async function geometry(page: Page) {
  return page.evaluate(() => {
    const m = (window as any).meta2d
    return Object.fromEntries(
      m.store.data.pens.map((p: any) => {
        const r = p.calculative.worldRect,
          d = m.store.data
        return [
          p.id,
          {
            x: (r.x - d.origin.x) / d.scale,
            y: (r.y - d.origin.y) / d.scale,
            width: r.width / d.scale,
            height: r.height / d.scale,
          },
        ]
      }),
    )
  })
}
async function assertPixel(page: Page, id: string, expected: number[]) {
  await expect
    .poll(async () => {
      const actual = await pixel(page, id)
      return actual.every((channel, index) => Math.abs(channel - expected[index]!) <= 2)
    })
    .toBe(true)
}
test('图层列表用高对比选中态明确标记当前组件', async ({ page }) => {
  await setup(page)
  const canvas = page.getByTestId('meta2d-canvas')
  const beforeSelection = await canvas.screenshot()
  expect(await page.evaluate(() => (window as any).meta2d.store.active.length)).toBe(0)
  await row(page, '蓝色组件').getByRole('button').click()
  await expect
    .poll(() => page.evaluate(() => (window as any).meta2d.store.active.map((pen: any) => pen.id)))
    .toEqual(['蓝色组件'])
  await expect.poll(async () => (await canvas.screenshot()).equals(beforeSelection)).toBe(false)
  await expect(row(page, '蓝色组件')).toHaveClass(/active/)
  await expect(row(page, '蓝色组件')).toHaveAttribute('aria-current', 'true')
  await expect(row(page, '红色组件')).not.toHaveClass(/active/)
  await expect(row(page, '蓝色组件')).toHaveCSS('background-color', 'rgb(231, 239, 255)')
  await expect(row(page, '蓝色组件')).toHaveCSS('border-color', 'rgb(183, 202, 255)')
  await expect(row(page, '蓝色组件').locator('.layer-select')).toHaveCSS('font-weight', '600')

  await row(page, '红色组件').getByRole('button').click()
  await expect(row(page, '红色组件')).toHaveAttribute('aria-current', 'true')
  await expect(row(page, '蓝色组件')).not.toHaveAttribute('aria-current', 'true')

  await page.getByRole('button', { name: '切换到黑夜模式', exact: true }).click()
  await expect(row(page, '红色组件')).toHaveCSS('background-color', 'rgb(27, 49, 88)')
  await expect(row(page, '红色组件')).toHaveCSS('border-color', 'rgb(66, 107, 180)')
})
test('两个组件直接交换遮挡顺序，位置不变，可撤销重做、保存重开和预览', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await setup(page)
  await expect(page.getByRole('button', { name: '新建分组', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '解组', exact: true })).toHaveCount(0)
  await expect(page.locator('.layer-select')).toHaveText(['蓝色组件', '红色组件'])
  const before = await geometry(page)
  await assertPixel(page, '红色组件', [0, 0, 255])
  await drag(page, '红色组件', '蓝色组件')
  await expect(page.locator('.layer-select')).toHaveText(['红色组件', '蓝色组件'])
  await assertPixel(page, '红色组件', [255, 0, 0])
  expect(await geometry(page)).toEqual(before)
  expect((await data(page)).every((pen: any) => !pen.parentId)).toBe(true)
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  await assertPixel(page, '红色组件', [0, 0, 255])
  await page.getByRole('button', { name: '重做', exact: true }).click()
  await assertPixel(page, '红色组件', [255, 0, 0])
  await page.getByRole('button', { name: '保存', exact: true }).click()
  const saved = await page.evaluate((key) => localStorage.getItem(key)!, key)
  await page.reload()
  await page.getByRole('button', { name: '图层面板', exact: true }).click()
  await assertPixel(page, '红色组件', [255, 0, 0])
  await page
    .locator('input[accept=".json,application/json"]')
    .setInputFiles({
      name: 'layers.json',
      mimeType: 'application/json',
      buffer: Buffer.from(saved),
    })
  await page.getByRole('button', { name: '打开项目', exact: true }).click()
  await assertPixel(page, '红色组件', [255, 0, 0])
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect(row(page, '红色组件')).toHaveAttribute('draggable', 'false')
  await assertPixel(page, '红色组件', [255, 0, 0])
  await page.getByRole('button', { name: '返回编辑', exact: true }).click()
  await drag(page, '红色组件', '蓝色组件', 'after')
  await assertPixel(page, '红色组件', [0, 0, 255])
  await page.locator('.page-tabs').getByRole('button', { name: '第二画布', exact: true }).click()
  await expect(page.locator('.layer-row')).toHaveCount(0)
  await page.locator('.page-tabs').getByRole('button', { name: '主画布', exact: true }).click()
  await assertPixel(page, '红色组件', [0, 0, 255])
  expect(errors).toEqual([])
})

test('图片、半透明图形与卡片统一遮挡，拖动直接改变实际像素', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const image = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 20
    c.height = 20
    const ctx = c.getContext('2d')!
    ctx.fillStyle = '#00ff00'
    ctx.fillRect(0, 0, 20, 20)
    return c.toDataURL()
  })
  const card = {
    ...shape('卡片', ''),
    name: 'studioWidget',
    widget: { ...createWidget('card', '卡片'), theme: 'light' as const, content: '' },
  }
  await setup(page, [
    card,
    shape('半透明图形', 'rgba(255,0,0,0.5)'),
    { ...shape('绿色图片', ''), image },
  ])
  await expect(page.locator('.studio-widget-host')).toHaveCount(1)
  await assertPixel(page, '卡片', [0, 255, 0])
  await drag(page, '绿色图片', '卡片', 'after')
  await assertPixel(page, '卡片', [255, 127, 127])
  await drag(page, '卡片', '半透明图形')
  await assertPixel(page, '卡片', [255, 255, 255])
  await drag(page, '绿色图片', '卡片')
  await assertPixel(page, '卡片', [0, 255, 0])
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  await assertPixel(page, '卡片', [255, 255, 255])
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await assertPixel(page, '卡片', [255, 255, 255])
  await page.getByRole('button', { name: '返回编辑', exact: true }).click()
  await page.getByRole('button', { name: '放大', exact: true }).click()
  await assertPixel(page, '卡片', [255, 255, 255])
  await page.screenshot({ path: 'D:/Temp/scada-component-stack.png' })
  expect(errors).toEqual([])
})

test('上层图形挡住下层输入组件，调整顺序后输入正常且焦点不自动置顶', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const input = {
    ...shape('输入组件', ''),
    name: 'studioWidget',
    widget: createWidget('input', '输入组件'),
  }
  const rule = {
    ...createEventRule('cover-click'),
    action: 'message' as const,
    value: '上层组件被点击',
  }
  const cover = { ...shape('遮挡组件', '#ff0000'), studioEvents: [rule] }
  await setup(page, [input, cover])
  await page.getByRole('button', { name: '预览', exact: true }).click()
  const field = page.locator('.studio-widget-host input')
  await expect(field).toBeVisible()
  const box = (await field.boundingBox())!
  await page.mouse.move(box.x + 20, box.y + box.height / 2)
  await page.waitForTimeout(70)
  await page.mouse.click(box.x + 20, box.y + box.height / 2)
  await expect(field).not.toBeFocused()
  await expect(page.getByText('上层组件被点击', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '返回编辑', exact: true }).click()
  await drag(page, '输入组件', '遮挡组件')
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await field.fill('可输入')
  await expect(field).toHaveValue('可输入')
  const z = await page
    .locator('.studio-widget-host')
    .evaluate((el) => (el as HTMLElement).style.zIndex)
  await page.mouse.click(box.x - 40, box.y - 40)
  expect(
    await page.locator('.studio-widget-host').evaluate((el) => (el as HTMLElement).style.zIndex),
  ).toBe(z)
  expect(errors).toEqual([])
})

test('旧项目的父子关系保留，子组件可独立排序，导入保持绘制顺序', async ({ page }) => {
  const group: StudioPen = {
    id: 'group',
    name: 'combine',
    label: '旧分组',
    x: 300,
    y: 200,
    width: 700,
    height: 500,
    children: ['a', 'b'],
    color: '#00000000',
    lineWidth: 0,
  }
  const a = { ...shape('a', '#ff0000'), parentId: 'group', x: 0.1, y: 0.1, width: 0.5, height: 0.5 }
  const b = { ...shape('b', '#0000ff'), parentId: 'group', x: 0.2, y: 0.2, width: 0.5, height: 0.5 }
  await setup(page, [group, a, b, shape('c', '#00ff00')])
  const before = await geometry(page)
  await expect(page.locator('.layer-select')).toHaveText(['c', 'b', 'a'])
  await drag(page, 'a', 'c')
  expect((await data(page)).map((pen: any) => pen.id)).toEqual(['group', 'b', 'c', 'a'])
  expect((await data(page)).find((pen: any) => pen.id === 'a').parentId).toBe('group')
  expect(await geometry(page)).toEqual(before)
  await page.getByRole('button', { name: '保存', exact: true }).click()
  const saved = await page.evaluate((key) => localStorage.getItem(key)!, key)
  expect(parseProject(saved).pages[0]!.data.pens.map((pen) => pen.id)).toEqual([
    'group',
    'b',
    'c',
    'a',
  ])
  await page.reload()
  await page.getByRole('button', { name: '图层面板', exact: true }).click()
  await expect(page.locator('.layer-select')).toHaveText(['a', 'c', 'b'])
  expect((await data(page)).find((pen: any) => pen.id === 'a').parentId).toBe('group')
})

test('导入继续校验旧父子关系，拒绝循环与跨画布引用', () => {
  const project = fixture()
  const pens = project.pages[0]!.data.pens
  pens[0]!.parentId = 'missing'
  expect(() => parseProject(JSON.stringify(project))).toThrow('父图层不存在')
  pens[0]!.parentId = pens[1]!.id
  pens[1]!.parentId = pens[0]!.id
  expect(() => parseProject(JSON.stringify(project))).toThrow('图层不能放入自己')
  pens[0]!.parentId = undefined
  pens[1]!.parentId = undefined
  pens[0]!.children = [pens[1]!.id!, pens[1]!.id!]
  expect(() => parseProject(JSON.stringify(project))).toThrow('子图层格式')
})
