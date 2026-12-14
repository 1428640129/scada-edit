import { test as base, expect } from '@playwright/test'
export { expect }
export type { Page, Locator, WebSocketRoute } from '@playwright/test'

// Exercise the real page guard with a mocked, server-validated session.
export const test = base.extend({
  page: async ({ page }, use) => {
    await page.addInitScript(() => {
      if (!sessionStorage.getItem('scada-studio.auth.v1'))
        sessionStorage.setItem(
          'scada-studio.auth.v1',
          JSON.stringify({ token: 'test-session-token' }),
        )
    })
    // These renderer tests keep the legacy in-process preview route; the
    // independent published application has its own login integration suite.
    await page.route('**/settings.js', async route => {
      const response = await route.fetch()
      await route.fulfill({ response, body: await response.text() + '\nwindow.SCADA_CONFIG.publishUrl = location.origin + "/preview";\n' })
    })
    await page.route('**/*', async (route) => {
      const path = new URL(route.request().url()).pathname
      if (path.endsWith('/system/user/getInfo'))
        return route.fulfill({
          json: { code: 200, data: { user: { userName: 'tester', nickName: '测试用户' } } },
        })
      if (path.endsWith('/scada/getCurrentTenantProject'))
        return route.fulfill({ json: { code: 200, data: null } })
      if (path.endsWith('/scada/list'))
        return route.fulfill({ json: { code: 200, data: { rows: [], total: 0 } } })
      if (path.endsWith('/scada/getProjectAllTenant'))
        return route.fulfill({ json: { code: 200, data: { tenantEnabled: false, voList: [] } } })
      if (path.endsWith('/resourceClassification/list') || path.endsWith('/resource/list'))
        return route.fulfill({ json: { code: 200, rows: [], total: 0 } })
      if (path.endsWith('/auth/code'))
        return route.fulfill({ json: { code: 200, data: { captchaEnabled: false } } })
      if (path.endsWith('/auth/refresh') || path.endsWith('/auth/logout'))
        return route.fulfill({ json: { code: 200 } })
      return route.fallback()
    })
    await use(page)
  },
})
