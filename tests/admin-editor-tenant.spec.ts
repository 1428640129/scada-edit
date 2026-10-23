import { test, expect } from './fixtures'

test('5668 后台选择其他租户后，缓存 admin 项目不会覆盖编辑器入口', async ({ page }) => {
  let activeTenant = 'admin-tenant'
  const calls: string[] = []
  await page.addInitScript(() => { window.open = (url) => { (window as any).editorEntry = String(url); return null } })
  await page.routeWebSocket('**/*', () => {})
  await page.route('**/api/**', async route => {
    const url = new URL(route.request().url())
    if (!url.pathname.startsWith('/api/')) return route.fallback()
    const path = url.pathname.slice(4)
    calls.push(path)
    const ok = (data: unknown) => route.fulfill({ json: { code: 200, data } })
    if (path === '/system/user/getInfo') return ok({ roles: ['superadmin'], permissions: ['*:*:*'], user: { userId: '1', userName: 'admin', tenantId: '000000' } })
    if (path === '/auth/code') return ok({ captchaEnabled: false })
    if (path === '/scada/getProjectAllTenant') return ok({ tenantEnabled: true, voList: [
      { tenantId: 'admin-tenant', companyName: '默认项目', projectId: 'admin-project', projectPageId: 'admin-page' },
      { tenantId: '826352', companyName: '租户项目', projectId: '2014586781924204547', projectPageId: '2090394281265471490' },
    ] })
    if (path.startsWith('/system/tenant/dynamic/')) { activeTenant = path.split('/').pop()!; return ok(null) }
    if (path === '/scada/getCurrentTenantProject') return ok(activeTenant === '826352' ? { projectId: '2014586781924204547', projectPageId: '2090394281265471490' } : { projectId: 'admin-project', projectPageId: 'admin-page' })
    if (path === '/scada/list') return ok({ rows: [{ projectId: 'admin-project', projectPageId: 'admin-page' }], total: 1 })
    if (path === '/system/menu/getRouters') return ok([
      { name: 'Iot', path: '/iot', component: 'Layout', meta: { title: '物联管理' }, children: [{ name: 'Protocol', path: 'protocol', component: 'iot/protocol/index', meta: { title: '协议' }, children: [] }] },
      { name: 'ScadaEditor', path: '/scadaEditor', component: 'Layout', meta: { title: '可视化管理' }, children: [{ name: 'EditorEntry', path: 'http://localhost:8892', component: 'Link', meta: { title: '进入编辑器', link: 'http://localhost:8892' }, children: [] }] },
    ])
    if (path === '/system/menu/list') return ok([{ menuId: '1000', menuName: '可视化管理', path: 'scadaEditor', children: [{ menuId: '1001', parentId: '1000', menuName: '进入编辑器', path: 'http://localhost:8892', orderNum: 1 }, { menuId: '1002', parentId: '1000', menuName: '进入发布页面', path: 'http://localhost:8893', orderNum: 2 }] }])
    if (path === '/system/menu/1001') return ok({ menuId: '1001', parentId: '1000', menuName: '进入编辑器', path: 'http://localhost:8892', orderNum: 1 })
    if (path.endsWith('/list')) return route.fulfill({ json: { code: 200, rows: [], total: 0 } })
    return ok([])
  })
  await page.goto('http://localhost:5668/iot/protocol?t=admin-session')
  const leaf = page.getByRole('menuitem').filter({ hasText: '进入编辑器' })
  const parent = page.getByRole('menuitem').filter({ hasText: '可视化管理' })
  await expect(leaf.or(parent).first()).toBeVisible({ timeout: 20000 })
  // Reproduce the persistent admin project cache immediately after selecting B.
  await page.evaluate(async () => {
    const tenantPath = '/src/store/tenant.ts', tmpPath = '/src/store/tmp.ts'
    const { useTenantStore } = await import(/* @vite-ignore */ tenantPath)
    const { useTmpStore } = await import(/* @vite-ignore */ tmpPath)
    useTenantStore().setSelectedTenantId('826352')
    useTmpStore().setCurrentTenantProjectId('admin-project')
    useTmpStore().setCurrentTenantProjectPageId('admin-page')
  })
  await (await leaf.isVisible() ? leaf : parent).click()
  await expect.poll(() => page.evaluate(() => (window as any).editorEntry || '')).not.toBe('')
  const address = new URL(await page.evaluate(() => (window as any).editorEntry))
  expect(address.searchParams.get('tenantId')).toBe('826352')
  expect(address.searchParams.get('projectId')).toBe('2014586781924204547')
  expect(address.searchParams.get('projectPageId')).toBe('2090394281265471490')
  expect(address.searchParams.get('token')).toBe('admin-session')
  expect(calls).toContain('/system/tenant/dynamic/826352')
})
