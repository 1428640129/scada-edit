import { test, expect, type Page } from './fixtures'
import { createWidget, parseWidget } from '../src/core/widgets'
import { createMenuSettings, menuEntries, parseMenuSettings } from '../src/core/menu'
import { normalizeSettings } from '../src/core/page-settings'
import type { StudioProject, StudioPen } from '../src/core/types'
const P = '2026128374223949826', Q = '2026128374223949881', R = '2026128374223949882', T = '2026128374223949883'
function project(): StudioProject {
  return { schema: 'xutu-studio', version: 1, id: 'menu-test', name: '菜单测试', activePageId: 'a', pages:
    ['首页', '设备监控', '能耗统计'].map((name, i) => ({ id: ['a', 'b', 'c'][i]!, projectPageId: [Q, R, T][i], name,
      settings: normalizeSettings({ width: 1280, height: 720, showPublishedMenu: false }),
      data: { width: 1280, height: 720, scale: 1, x: 0, y: 0, origin: { x: 0, y: 0 }, center: { x: 0, y: 0 }, pens: [{ id: 'menu', name: 'studioWidget',
        x: 70, y: 70, width: 720, height: 90, widget: createWidget('menu', '页面菜单') }] },
    })) }
}
async function seed(page: Page) {
  const local = project()
  for (const p of local.pages) delete p.projectPageId
  await page.addInitScript(project => {
    if (!localStorage.getItem('menu-seeded')) {
      localStorage.setItem('menu-seeded', '1'); localStorage.setItem('xutu-studio.project.v1', JSON.stringify(project))
    }
    localStorage.setItem('xutu-studio.inspector-layout.v2', JSON.stringify({ mode: 'docked' }))
  }, JSON.parse(JSON.stringify(local)))
  await page.goto('/')
  await expect(page.locator('.page-menu')).toBeVisible()
}
async function properties(page: Page) {
  await page.evaluate(() => { const m = (window as any).meta2d; m.active([m.store.data.pens[0]]) })
  const panel = page.locator('.widget-properties .menu-properties')
  await expect(panel).toBeVisible()
  return panel
}
async function option(page: Page, label: string, name: string) {
  await page.locator('.widget-properties .menu-properties').getByLabel(label, { exact: true }).click()
  await page.locator('.n-base-select-menu:visible').last().locator('.n-base-select-option').filter({ hasText: name }).click()
}

test('菜单配置可保存，目标仅在项目页面中解析，失效目标和禁用项不可跳转', () => {
  const menu = parseMenuSettings({ ...createMenuSettings(), mode: 'custom', items: [
    { id: '1', label: '监控', pageId: R }, { id: '2', pageId: 'unknown' }, { id: '3', pageId: 'a', disabled: true },
  ] })
  const items = menuEntries(menu, { currentPageId: 'b', pages: project().pages.map(p => ({ id: p.id, name: p.name, projectPageId: p.projectPageId })) })
  expect(items[0]).toMatchObject({ target: 'b', active: true, disabled: false })
  expect(items[1]!.disabled).toBe(true); expect(items[2]!.disabled).toBe(true)
  const widget = parseWidget({ ...createWidget('menu', '页面菜单'), menu })
  expect(parseWidget(JSON.parse(JSON.stringify(widget)))).toEqual(widget)
  expect(() => parseMenuSettings({ ...menu, items: [menu.items[0], menu.items[0]] })).toThrow('不能重复')
  expect(normalizeSettings().showPublishedMenu).toBe(true)
})

test('自动菜单编辑时不跳转，预览时切换画布并高亮当前页', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', e => errors.push(e.message))
  await seed(page)
  const nav = page.getByRole('navigation', { name: '页面菜单', exact: true })
  await expect(nav.getByRole('button', { name: '设备监控', exact: true })).toBeDisabled()
  await expect(nav.getByRole('button', { name: '首页', exact: true })).toHaveAttribute('aria-current', 'page')
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await nav.getByRole('button', { name: '设备监控', exact: true }).click()
  await expect(nav.getByRole('button', { name: '设备监控', exact: true })).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('button', { name: '返回编辑', exact: true })).toBeVisible()
  await nav.getByRole('button', { name: '首页', exact: true }).click()
  await expect(nav.getByRole('button', { name: '首页', exact: true })).toHaveAttribute('aria-current', 'page')
  await page.screenshot({ path: test.info().outputPath('horizontal-menu-preview.png') })
  expect(errors).toEqual([])
})

test('自定义菜单可选画布、改名、排序、禁用，保存重开并以纵向显示', async ({ page }) => {
  await seed(page); const panel = await properties(page)
  // Non-default editor zoom must not change the default sidebar design height.
  await page.evaluate(() => (window as any).meta2d.scale(0.65))
  await option(page, '菜单方向', '纵向侧栏')
  const sidebarRect = () => page.evaluate(() => {
    const m = (window as any).meta2d, p = m.store.data.pens[0], d = m.store.data
    const r = p.calculative.worldRect, rounded = (v: number) => Math.round(v * 1e6) / 1e6
    return { x: rounded((r.x - d.origin.x) / d.scale), y: rounded((r.y - d.origin.y) / d.scale),
      width: rounded(r.width / d.scale), height: rounded(r.height / d.scale), layout: p.widget.menu.layout }
  })
  await expect.poll(sidebarRect).toEqual({ x: 70, y: 0, width: 720, height: 720, layout: 'vertical' })
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  await expect.poll(sidebarRect).toEqual({ x: 70, y: 70, width: 720, height: 90, layout: 'horizontal' })
  await page.getByRole('button', { name: '重做', exact: true }).click()
  await expect.poll(sidebarRect).toEqual({ x: 70, y: 0, width: 720, height: 720, layout: 'vertical' })
  await option(page, '菜单内容', '自定义菜单项')
  await panel.getByRole('button', { name: '添加菜单项', exact: true }).click()
  await panel.getByRole('textbox', { name: '菜单名称 1', exact: true }).fill('设备总览')
  await option(page, '菜单目标画布 1', '设备监控')
  await panel.getByRole('button', { name: '添加菜单项', exact: true }).click()
  await panel.getByRole('textbox', { name: '菜单名称 2', exact: true }).fill('用能分析')
  await option(page, '菜单目标画布 2', '能耗统计')
  await panel.getByRole('switch', { name: '禁用菜单项 2', exact: true }).click()
  await panel.getByRole('button', { name: '菜单项上移 2', exact: true }).click()
  await page.evaluate(() => {
    const m = (window as any).meta2d
    m.setValue({ id: 'menu', width: 260, height: 270 }, { history: false, doEvent: false }); m.render()
  })
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.reload(); await expect(page.locator('.menu-vertical')).toBeVisible()
  const menu = await page.evaluate(() => (window as any).meta2d.store.data.pens[0].widget.menu)
  expect(menu.items.map((i: any) => i.label)).toEqual(['用能分析', '设备总览'])
  expect(menu.items[0].disabled).toBe(true)
  const savedHeight = (await sidebarRect()).height
  expect(savedHeight).toBe(270) // Subsequent menu edits preserve a manually chosen height.
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect(page.locator('.page-menu').getByRole('button', { name: '用能分析', exact: true })).toBeDisabled()
  await page.screenshot({ path: test.info().outputPath('vertical-menu-preview.png') })
  await page.locator('.page-menu').getByRole('button', { name: '设备总览', exact: true }).click()
  await expect(page.locator('.page-menu').getByRole('button', { name: '设备监控', exact: true })).toHaveAttribute('aria-current', 'page')
})

test('自动菜单跟随画布改名，菜单组件可从组件库添加', async ({ page }) => {
  await seed(page)
  await page.evaluate(() => {
    const m = (window as any).meta2d; m.active([m.store.data.pens[0]])
  })
  await page.getByRole('textbox', { name: '搜索资源' }).fill('页面菜单')
  await page.getByRole('button', { name: '添加页面菜单', exact: true }).click()
  await expect(page.locator('.page-menu')).toHaveCount(2)
  await expect(page.locator('.page-menu').first().getByRole('button')).toHaveCount(3)
  await page.evaluate(() => (window as any).meta2d.inactive())
  await page.getByRole('textbox', { name: '画布名称', exact: true }).fill('运行首页')
  await expect(page.locator('.page-menu').first().getByRole('button', { name: '运行首页', exact: true })).toBeVisible()
})

test('画布菜单保存后正常显示，画布设置不再提供顶部菜单开关', async ({ page }) => {
  await seed(page)
  await page.evaluate(() => (window as any).meta2d.inactive())
  await expect(page.getByRole('switch', { name: '发布后显示顶部切换菜单', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.reload()
  await expect(page.locator('.page-menu')).toBeVisible()
})

async function backend(page: Page, custom = false, show = false) {
  const data = project(); data.projectId = P
  if (custom) (data.pages[0]!.data.pens[0]! as StudioPen).widget = { ...createWidget('menu', '页面菜单'), menu: {
    ...createMenuSettings(), mode: 'custom', items: [{ id: 'b', label: '跳到设备', pageId: R, disabled: false }, { id: 'c', label: '未发布能耗', pageId: T, disabled: false }],
  } } as any
  for (const p of data.pages) p.settings!.showPublishedMenu = show
  const rows = data.pages.map((p, i) => ({ projectId: P, projectPageId: p.projectPageId, projectPageName: p.name, type: '2', parentId: '-1',
    orderNum: i, deployStatus: i === 2 ? '0' : '1', componentInfo: JSON.stringify({ ...data, activePageId: p.id, pages: [p] }) }))
  const methods: string[] = []
  await page.route('**/api/**', route => {
    const url = new URL(route.request().url()), p = url.pathname.replace('/api', '')
    if (p.startsWith('/system/') || p.startsWith('/auth/')) return route.fallback()
    methods.push(route.request().method())
    const ok = (data: unknown) => route.fulfill({ json: { code: 200, data } })
    if (p === '/scada/' + P) return ok({ projectId: P, projectName: '菜单发布测试', projectPageId: Q })
    if (p === '/projectPage/getProjectPageTree') return ok(rows.map(({ componentInfo, ...meta }) => meta))
    const row = rows.find(r => p === '/projectPage/' + r.projectPageId)
    if (row) return ok(row)
    return route.fallback()
  })
  return methods
}
test('发布菜单仅展示已发布页面，顶部菜单关闭后仍可导航，刷新保留访问目标', async ({ page }) => {
  const methods = await backend(page)
  await page.goto('/preview?projectId=' + P + '&projectPageId=' + Q)
  await expect(page.getByTestId('published-runtime')).toBeVisible()
  await expect(page.getByLabel('切换已发布页面')).toHaveCount(0)
  const nav = page.getByRole('navigation', { name: '页面菜单', exact: true })
  await expect(nav.getByRole('button')).toHaveCount(2)
  await expect(nav).not.toContainText('能耗统计')
  await nav.getByRole('button', { name: '设备监控', exact: true }).click()
  await expect(nav.getByRole('button', { name: '设备监控', exact: true })).toHaveAttribute('aria-current', 'page')
  await expect(page).toHaveURL(new RegExp('projectPageId=' + R))
  await page.reload()
  await expect(nav.getByRole('button', { name: '设备监控', exact: true })).toHaveAttribute('aria-current', 'page')
  expect(methods.every(method => method === 'GET')).toBe(true)
})
test('发布自定义菜单解析后台页面编号，未发布项禁用，旧配置也不显示顶部栏', async ({ page }) => {
  await backend(page, true, true)
  await page.goto('/preview?projectId=' + P + '&projectPageId=' + Q)
  await expect(page.getByLabel('切换已发布页面')).toHaveCount(0)
  await expect(page.getByTestId('published-runtime').locator('header')).toHaveCount(0)
  const nav = page.getByRole('navigation', { name: '页面菜单', exact: true })
  await expect(nav.getByRole('button', { name: '未发布能耗', exact: true })).toBeDisabled()
  await nav.getByRole('button', { name: '跳到设备', exact: true }).click()
  await expect(page).toHaveURL(new RegExp('projectPageId=' + R))
})
