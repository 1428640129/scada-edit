import { test, expect, type Page } from './fixtures'
import { createWidget } from '../src/core/widgets'
import {
  createEventRule,
  defaultAnimation,
  parseAnimation,
  parseEvents,
} from '../src/core/behaviors'
import { parseProject } from '../src/core/project'
import type { StudioPen, StudioProject } from '../src/core/types'

const key = 'xutu-studio.project.v1'
const rect = (id: string, x = 80): StudioPen => ({
  id,
  name: 'rectangle',
  label: id,
  text: '设计文字',
  x,
  y: 100,
  width: 160,
  height: 90,
  background: '#eff4ff',
  color: '#7295ec',
})
const control = (id: string, kind: 'button' | 'number' | 'table', x = 80): StudioPen => ({
  id,
  name: 'studioWidget',
  label: id,
  x,
  y: 260,
  width: kind === 'table' ? 360 : 220,
  height: kind === 'table' ? 220 : 110,
  widget: createWidget(kind, id),
})
function project(pens: StudioPen[], second: StudioPen[] = []): StudioProject {
  return {
    schema: 'xutu-studio',
    version: 1,
    id: 'behaviors',
    name: '动画事件测试',
    activePageId: 'p1',
    pages: [
      {
        id: 'p1',
        name: '主画布',
        data: {
          x: 0,
          y: 0,
          scale: 1,
          origin: { x: 0, y: 0 },
          center: { x: 640, y: 360 },
          width: 1280,
          height: 720,
          pens,
        },
      },
      {
        id: 'p2',
        name: '第二画布',
        data: {
          x: 0,
          y: 0,
          scale: 1,
          origin: { x: 0, y: 0 },
          center: { x: 640, y: 360 },
          width: 1280,
          height: 720,
          pens: second,
        },
      },
    ],
  }
}
async function setup(page: Page, pens: StudioPen[], second: StudioPen[] = []) {
  await page.addInitScript(({ key, json }) => localStorage.setItem(key, json), {
    key,
    json: JSON.stringify(project(pens, second)),
  })
  await page.goto('/')
  await expect(page.locator('.meta2d-canvas canvas').first()).toBeVisible()
}
async function select(page: Page, id: string) {
  await page.evaluate((id) => {
    const m = (window as any).meta2d
    m.active([m.findOne(id)])
  }, id)
}
async function tab(page: Page, label: string) {
  await page.locator('.property-tabs .n-tabs-tab').filter({ hasText: label }).click()
}
async function choose(page: Page, testId: string, label: string) {
  await page.getByTestId(testId).last().click()
  await page.getByText(label, { exact: true }).last().click()
}
async function value(page: Page, id: string, field: string) {
  return page.evaluate(({ id, field }) => (window as any).meta2d.findOne(id)?.[field], {
    id,
    field,
  })
}
async function nativeClick(page: Page, id: string, double = false) {
  const point = await page.evaluate((id) => {
    const m = (window as any).meta2d,
      p = m.findOne(id),
      r = p.calculative.worldRect
    const b = m.canvas.externalElements.getBoundingClientRect(),
      d = m.store.data
    return {
      x: b.left + (d.x || 0) + r.x + r.width / 2,
      y: b.top + (d.y || 0) + r.y + r.height / 2,
    }
  }, id)
  if (double) await page.mouse.dblclick(point.x, point.y)
  else await page.mouse.click(point.x, point.y)
}
async function preview(page: Page) {
  await page.getByRole('button', { name: '预览', exact: true }).click()
}

test('动画页可配置播放暂停停止，预览退出还原，保存导出只保留动画配置', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await setup(page, [rect('设备')])
  await select(page, '设备')
  await tab(page, '动画')
  await choose(page, 'animation-kind', '持续旋转')
  await page.getByRole('textbox', { name: '动画时长' }).fill('1')
  await page.getByRole('button', { name: '播放预览', exact: true }).click()
  await expect.poll(() => page.evaluate(() => (window as any).meta2d.store.animates.size)).toBe(1)
  await expect
    .poll(() => page.evaluate(() => (window as any).meta2d.findOne('设备').calculative.rotate))
    .toBeGreaterThan(1)
  await page.getByRole('button', { name: '暂停动画' }).click()
  await expect
    .poll(() => page.evaluate(() => !!(window as any).meta2d.findOne('设备').calculative.pause))
    .toBe(true)
  await page.getByRole('button', { name: '继续动画' }).click()
  await expect
    .poll(() => page.evaluate(() => !!(window as any).meta2d.findOne('设备').calculative.pause))
    .toBe(false)
  await page.getByRole('button', { name: '停止动画' }).click()
  await expect.poll(() => page.evaluate(() => (window as any).meta2d.store.animates.size)).toBe(0)
  await page.getByRole('button', { name: '返回编辑' }).click()
  await expect.poll(() => value(page, '设备', 'rotate')).toBe(0)
  await page.getByRole('button', { name: '保存', exact: true }).click()
  const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), key)
  expect(saved.pages[0].data.pens[0].studioAnimation).toMatchObject({
    kind: 'rotate',
    duration: 1000,
  })
  expect(saved.pages[0].data.pens[0].frames).toBeUndefined()
  expect(
    (parseProject(JSON.stringify(saved)).pages[0].data.pens[0] as StudioPen).studioAnimation?.kind,
  ).toBe('rotate')
  expect(errors).toEqual([])
})

test('事件页配置单击显隐，编辑态不执行，原生图形单击与双击可联动', async ({ page }) => {
  await setup(page, [rect('触发器'), rect('目标', 450)])
  await select(page, '触发器')
  await tab(page, '事件')
  await page.getByRole('button', { name: '添加事件', exact: true }).click()
  await choose(page, 'event-target', '目标 · 目标')
  await nativeClick(page, '触发器')
  expect(await value(page, '目标', 'visible')).not.toBe(false)
  await preview(page)
  await nativeClick(page, '触发器')
  await expect.poll(() => value(page, '目标', 'visible')).toBe(false)
  await nativeClick(page, '触发器')
  await expect.poll(() => value(page, '目标', 'visible')).toBe(true)
  await page.getByRole('button', { name: '返回编辑' }).click()
  await select(page, '触发器')
  await tab(page, '事件')
  await choose(page, 'event-trigger', '双击')
  await choose(page, 'event-action', '修改属性')
  await page.getByRole('textbox', { name: '事件目标值' }).fill('双击后文字')
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await nativeClick(page, '触发器', true)
  await expect.poll(() => value(page, '目标', 'text')).toBe('双击后文字')
  await page.getByRole('button', { name: '返回编辑' }).click()
  expect(await value(page, '目标', 'text')).toBe('设计文字')
})

test('控件改变值按条件联动，只由用户输入触发，回车加失焦不会重复执行', async ({ page }) => {
  const input = control('输入值', 'number'),
    target = rect('目标', 450)
  input.studioEvents = [
    {
      ...createEventRule('change'),
      trigger: 'change',
      action: 'toggleVisible',
      targetId: '目标',
      condition: '=',
      compareValue: '0',
    },
  ]
  await setup(page, [input, target])
  await preview(page)
  const box = page.locator('[data-widget-id="输入值"]').getByRole('textbox')
  await box.fill('1')
  await box.press('Enter')
  expect(await value(page, '目标', 'visible')).not.toBe(false)
  await box.fill('0')
  await box.press('Enter')
  await nativeClick(page, '目标')
  await expect.poll(() => value(page, '目标', 'visible')).toBe(false)
  // Applying runtime values is not a user change event.
  await page.evaluate(() => {
    const m = (window as any).meta2d,
      p = m.findOne('输入值')
    m.setValue({ id: p.id, widget: { ...p.widget, value: 30 } }, { history: false, doEvent: false })
  })
  expect(await value(page, '目标', 'visible')).toBe(false)
  await page.getByRole('button', { name: '返回编辑' }).click()
  expect(await value(page, '目标', 'visible')).not.toBe(false)
})

test('点位变化触发事件且隐藏的源组件仍能处理后续数据', async ({ page }) => {
  const source = rect('点位源'),
    target = rect('读值', 450)
  source.visible = false
  source.binding = { pointId: 'water.temperature', source: 'demo', mode: 'value', suffix: '' }
  source.studioEvents = [
    {
      ...createEventRule('telemetry'),
      trigger: 'dataChange',
      action: 'setProperty',
      targetId: '读值',
      property: 'text',
      valueSource: 'trigger',
    },
  ]
  await setup(page, [source, target])
  await preview(page)
  await expect.poll(() => value(page, '读值', 'text')).toMatch(/^\d+\.\d+$/)
  await page.getByRole('button', { name: '返回编辑' }).click()
  expect(await value(page, '读值', 'text')).toBe('设计文字')
})

test('DOM 控件和管线动画同步播放，按钮事件可在预览中来回切换画布', async ({ page }) => {
  const button = control('去第二画布', 'button'),
    back = control('返回主画布', 'button')
  button.studioAnimation = { ...defaultAnimation, kind: 'blink', duration: 900 }
  button.studioEvents = [{ ...createEventRule('nav'), action: 'navigate', pageId: 'p2' }]
  back.studioEvents = [{ ...createEventRule('back'), action: 'navigate', pageId: 'p1' }]
  const line: StudioPen = {
    id: '管线',
    name: 'line',
    type: 1,
    x: 450,
    y: 100,
    width: 260,
    height: 0,
    anchors: [
      { id: 'a', penId: '管线', x: 0, y: 0 },
      { id: 'b', penId: '管线', x: 1, y: 0 },
    ],
    lineWidth: 8,
    color: '#8b9cb4',
    studioAnimation: { ...defaultAnimation, kind: 'flow' },
  }
  await setup(page, [button, line], [back])
  await preview(page)
  await expect.poll(() => page.evaluate(() => (window as any).meta2d.store.animates.size)).toBe(2)
  await expect
    .poll(() =>
      page
        .locator('.studio-widget-host[data-pen-id="去第二画布"]')
        .evaluate((e) => Number(getComputedStyle(e).opacity)),
    )
    .toBeLessThan(0.9)
  await expect
    .poll(() => page.evaluate(() => (window as any).meta2d.findOne('管线').calculative.animatePos))
    .toBeGreaterThan(0)
  await page.locator('[data-widget-id="去第二画布"]').getByRole('button').click()
  await expect(page.locator('.canvas-caption')).toContainText('第二画布')
  await page.locator('[data-widget-id="返回主画布"]').getByRole('button').click()
  await expect(page.locator('.canvas-caption')).toContainText('主画布')
  await page.getByRole('button', { name: '返回编辑' }).click()
  await expect.poll(() => page.evaluate(() => (window as any).meta2d.store.animates.size)).toBe(0)
  expect(
    await page
      .locator('.studio-widget-host[data-pen-id="去第二画布"]')
      .evaluate((e) => Number(getComputedStyle(e).opacity)),
  ).toBe(1)
})

test('数据页可校验并应用表格 JSON，配置保存后可重新导入', async ({ page }) => {
  await setup(page, [control('设备表', 'table')])
  await select(page, '设备表')
  await tab(page, '数据')
  await page.locator('.table-advanced-data > summary').click()
  const input = page.getByRole('textbox', { name: '组件数据 JSON' })
  await input.fill('{')
  await page.getByRole('button', { name: '应用数据' }).click()
  await expect(page.locator('.behavior-error')).toBeVisible()
  await input.fill(
    JSON.stringify({
      columns: [
        { key: 'name', title: '设备' },
        { key: 'value', title: '温度' },
      ],
      rows: [{ name: '冷机 A', value: 28 }],
    }),
  )
  await page.getByRole('button', { name: '应用数据' }).click()
  await expect(page.locator('[data-widget-id="设备表"]')).toContainText('冷机 A')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  const saved = await page.evaluate((key) => localStorage.getItem(key)!, key)
  expect((parseProject(saved).pages[0].data.pens[0] as StudioPen).widget?.rows).toEqual([
    { name: '冷机 A', value: 28 },
  ])
})

test('复制多个组件时动画和事件保留，内部联动目标跟随副本', async ({ page }) => {
  const first = rect('触发器'),
    second = rect('目标', 450)
  first.studioAnimation = { ...defaultAnimation, kind: 'rotate' }
  first.studioEvents = [{ ...createEventRule('copy'), targetId: '目标' }]
  await setup(page, [first, second])
  await page.evaluate(() => {
    const m = (window as any).meta2d
    m.active([m.findOne('触发器'), m.findOne('目标')])
  })
  await page.getByRole('button', { name: '复制图形', exact: true }).click()
  const pens: StudioPen[] = await page.evaluate(() => (window as any).meta2d.data().pens)
  const copy = pens.find((p) => p.id !== '触发器' && p.label === '触发器')!
  const target = pens.find((p) => p.id !== '目标' && p.label === '目标')!
  expect(copy.studioAnimation?.kind).toBe('rotate')
  expect(copy.studioEvents?.[0].targetId).toBe(target.id)
  expect(copy.studioEvents?.[0].id).not.toBe('copy')
})

test('导入动画事件仅保留声明式字段，拒绝脚本链接与无效配置', () => {
  expect(() => parseAnimation({ kind: 'rotate', duration: NaN })).toThrow()
  expect(() =>
    parseEvents([{ ...createEventRule('a'), action: 'link', url: 'javascript:alert(1)' }]),
  ).toThrow()
  expect(() => parseEvents([{ ...createEventRule('a'), action: 'unknown' }])).toThrow()
  const p = rect('安全图形')
  p.studioEvents = [{ ...createEventRule('safe'), action: 'message', value: 'hello' }]
  const input = project([p])
  ;(input.pages[0].data.pens[0] as any).events = [{ name: 'click', action: 7, value: 'alert(1)' }]
  const result = parseProject(JSON.stringify(input))
  expect(result.pages[0].data.pens[0].events).toBeUndefined()
  expect((result.pages[0].data.pens[0] as StudioPen).studioEvents?.[0].value).toBe('hello')
})

test('有限次数动画暂停不消耗播放时间，管线按配置秒数完成', async ({ page }) => {
  const node = rect('旋转元件')
  node.studioAnimation = { ...defaultAnimation, kind: 'rotate', duration: 800, cycles: 1 }
  const line: StudioPen = {
    id: '定时管线',
    name: 'line',
    type: 1,
    x: 450,
    y: 100,
    width: 260,
    height: 0,
    anchors: [
      { id: 'a', penId: '定时管线', x: 0, y: 0 },
      { id: 'b', penId: '定时管线', x: 1, y: 0 },
    ],
    lineWidth: 8,
    studioAnimation: { ...defaultAnimation, kind: 'flow', duration: 800, cycles: 1 },
  }
  await setup(page, [node, line])
  await preview(page)
  await expect
    .poll(() =>
      page.evaluate(() => {
        const m = (window as any).meta2d
        return (
          !!m.findOne('旋转元件').calculative.start &&
          !!m.findOne('定时管线').calculative.cycleStart
        )
      }),
    )
    .toBe(true)
  await page.getByRole('button', { name: '暂停动画' }).click()
  await page.waitForTimeout(1000)
  await page.getByRole('button', { name: '继续动画' }).click()
  await page.waitForTimeout(100)
  expect(await page.evaluate(() => (window as any).meta2d.store.animates.size)).toBe(2)
  await expect
    .poll(() => page.evaluate(() => (window as any).meta2d.store.animates.size), { timeout: 4000 })
    .toBe(0)
  await page.getByRole('button', { name: '返回编辑' }).click()
  expect(await value(page, '旋转元件', 'rotate')).toBe(0)
})

test.beforeEach(async ({ page }) => { await page.addInitScript(() => localStorage.setItem('xutu-studio.inspector-layout.v2', JSON.stringify({ mode: 'docked' }))) })
