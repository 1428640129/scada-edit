import { test, expect, type Page } from './fixtures'

const tenant = '826352', project = '2014586781924204547', pageId = '2090394281265471490'
async function setup(page: Page, options: { deny?: boolean; regular?: boolean; otherProject?: boolean } = {}) {
  const calls: string[] = []
  await page.addInitScript(() => {
    sessionStorage.setItem('engena-editor-project-id', 'admin-project')
    sessionStorage.setItem('engena-editor-default-page-id', 'admin-page')
  })
  const row = { projectId: project, projectPageId: pageId, projectPageName: '租户空调画布', parentId: '-1', orderNum: 1, type: '2', deployStatus: '1', componentInfo: '' }
  await page.route('**/api/**', async route => {
    const path = new URL(route.request().url()).pathname.slice(4)
    calls.push(path)
    const ok = (data: unknown) => route.fulfill({ json: { code: 200, data } })
    if (path === '/system/user/getInfo') return ok({ roles: options.regular ? ['user'] : [{ roleKey: 'superadmin' }], user: { userName: 'admin', tenantId: options.regular ? 'other-tenant' : '000000' } })
    if (path === '/scada/getProjectAllTenant') return ok({ tenantEnabled: true, voList: [{ tenantId: tenant, projectId: project, companyName: '租户项目' }] })
    if (path.startsWith('/system/tenant/dynamic/')) {
      if (options.deny) return route.fulfill({ json: { code: 500, msg: '租户切换失败' } })
      return ok(null)
    }
    if (path === '/scada/getCurrentTenantProject') return ok({ tenantId: tenant, projectId: options.otherProject ? 'admin-project' : project, projectPageId: pageId })
    if (path === '/scada/' + project) return ok({ tenantId: tenant, projectId: project, projectPageId: pageId, projectName: '租户项目' })
    if (path === '/projectPage/getProjectPageTree') {
      expect(new URL(route.request().url()).searchParams.get('projectId')).toBe(project)
      return ok([row])
    }
    if (path === '/projectPage/' + pageId) return ok(row)
    if (path === '/auth/code') return ok({ captchaEnabled: false })
    if (path === '/scada/list') return ok({ rows: [{ projectId: 'admin-project', projectPageId: 'admin-page' }], total: 1 })
    return ok(null)
  })
  return calls
}

test('admin 带入租户先切换再读取项目，忽略旧项目会话，刷新仍进入所选租户', async ({ page }) => {
  const calls = await setup(page)
  await page.goto('/?tenantId=' + tenant)
  await expect(page.locator('.canvas-caption')).toContainText('租户空调画布')
  expect(page.url()).toContain('tenantId=' + tenant)
  expect(page.url()).toContain('projectId=' + project)
  const dynamic = calls.indexOf('/system/tenant/dynamic/' + tenant)
  expect(dynamic).toBeGreaterThan(-1)
  expect(calls.indexOf('/scada/getCurrentTenantProject')).toBeGreaterThan(dynamic)
  expect(calls.indexOf('/scada/' + project)).toBeGreaterThan(dynamic)
  expect(calls.some(path => path.includes('admin-project') || path.includes('admin-page') || path === '/scada/list')).toBe(false)
  await page.reload()
  await expect(page.locator('.canvas-caption')).toContainText('租户空调画布')
  expect(calls.filter(path => path === '/system/tenant/dynamic/' + tenant)).toHaveLength(2)
})

test('哈希入口的租户和明确画布参数生效', async ({ page }) => {
  const calls = await setup(page)
  await page.goto('/#/edit?tenantId=' + tenant + '&projectId=' + project + '&projectPageId=' + pageId)
  await expect(page.locator('.canvas-caption')).toContainText('租户空调画布')
  expect(calls.indexOf('/projectPage/' + pageId)).toBeGreaterThan(calls.indexOf('/system/tenant/dynamic/' + tenant))
})

for (const mode of ['deny', 'regular', 'otherProject', 'stale-entry'] as const) {
  test('租户入口异常不会回退 admin 项目：' + mode, async ({ page }) => {
    const calls = await setup(page, { [mode]: true })
    await page.goto('/?tenantId=' + tenant + (mode === 'stale-entry' ? '&projectId=admin-project&projectPageId=admin-page' : ''))
    await expect(page.getByRole('heading', { name: '项目页面暂时无法打开' })).toBeVisible()
    await expect(page.locator('.studio-shell')).toHaveCount(0)
    expect(calls.some(path => path === '/scada/list' || path === '/scada/' + project || path.startsWith('/projectPage/'))).toBe(false)
    if (mode === 'regular') expect(calls.some(path => path.startsWith('/system/tenant/dynamic/'))).toBe(false)
  })
}
