import { test, expect, type Page } from '@playwright/test'
const authKey = 'scada-studio.auth.v1'
const projectKey = 'xutu-studio.project.v1'
const loginUrl = 'http://192.168.0.28:8890/auth/login'
const info = { code: 200, data: { user: { userName: 'tester', nickName: '测试账号' } } }

async function mockLogin(page: Page) {
  const visits: string[] = []
  await page.route(loginUrl + '**', async (route) => {
    visits.push(route.request().url())
    await route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<h1>原系统登录页</h1>' })
  })
  return visits
}
async function seed(page: Page, token = 'original-token') {
  await page.addInitScript(
    ({ key, token }) => {
      if (!sessionStorage.getItem(key)) sessionStorage.setItem(key, JSON.stringify({ token }))
    },
    { key: authKey, token },
  )
}
async function mockInfo(page: Page) {
  await page.route('**/api/system/user/getInfo', (route) => route.fulfill({ json: info }))
  await page.route('**/api/scada/getCurrentTenantProject', (route) =>
    route.fulfill({ json: { code: 200, data: null } }),
  )
  await page.route('**/api/scada/list**', (route) =>
    route.fulfill({ json: { code: 200, data: { rows: [], total: 0 } } }),
  )
}
async function editor(page: Page, url = '/') {
  await page.goto(url)
  await expect(page.locator('.meta2d-canvas canvas').first()).toBeVisible()
}
async function storedToken(page: Page) {
  return page.evaluate(
    (key) => JSON.parse(sessionStorage.getItem(key) || '{}').token ?? '',
    authKey,
  )
}
async function refresh(page: Page) {
  return page.evaluate(async () => {
    const path = '/src/stores/auth.ts'
    const { useAuthStore } = await import(/* @vite-ignore */ path)
    await useAuthStore().refresh()
  })
}

test('没有登录时所有编辑路径均被本地登录页拦截，后台登录入口不泄漏参数', async ({ page }) => {
  const visits = await mockLogin(page)
  const apis: string[] = []
  page.on('request', (req) => {
    if (req.url().includes('/api/')) apis.push(req.url())
  })
  for (const path of ['/', '/edit?projectId=123', '/preview']) {
    await page.goto(path)
    await expect(page.getByRole('heading', { name: path.includes('preview') ? '系统登录' : '账号登录', exact: true })).toBeVisible()
    await expect(page.locator('.studio-shell')).toHaveCount(0)
  }
  expect(
    apis.filter((url) => !url.includes('/api/scada/getProjectAllTenant') && !url.includes('/api/auth/code')),
  ).toEqual([])
  await page.getByRole('button', { name: '打开后台登录页' }).click()
  await expect(page.getByRole('heading', { name: '原系统登录页' })).toBeVisible()
  expect(visits).toEqual([loginUrl])
})

test('回调先校验登录，移除 URL 中 Token，保留业务参数并持久化当前会话', async ({ page }) => {
  const headers: Record<string, string>[] = []
  let release!: () => void
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/system/user/getInfo', async (route) => {
    headers.push(route.request().headers())
    await held
    await route.fulfill({ json: info })
  })
  await page.route('**/api/scada/123', (route) =>
    route.fulfill({
      json: {
        code: 200,
        data: { projectId: '123', projectPageId: '456', projectName: '认证项目' },
      },
    }),
  )
  const projectPage = {
    projectId: '123',
    projectPageId: '456',
    projectPageName: '认证页面',
    type: '2',
    componentInfo: '',
  }
  await page.route('**/api/projectPage/456', (route) =>
    route.fulfill({ json: { code: 200, data: projectPage } }),
  )
  await page.route('**/api/projectPage/getProjectPageTree?**', (route) =>
    route.fulfill({ json: { code: 200, data: [projectPage] } }),
  )
  await page.goto('/?projectId=123#/edit?token=Bearer%20callback-token&projectPageId=456')
  await expect(page.getByRole('heading', { name: '正在验证登录' })).toBeVisible()
  await expect(page.locator('.studio-shell')).toHaveCount(0)
  expect(page.url()).not.toContain('token=')
  expect(page.url()).toContain('projectId=123')
  expect(page.url()).toContain('projectPageId=456')
  release()
  await expect(page.locator('.studio-shell')).toBeVisible()
  expect(headers[0].authorization).toBe('Bearer callback-token')
  expect(headers[0].clientid).toBe('e5cd7e4891bf95d1d19206ce24a7b32e')
  expect(headers[0]['accept-language']).toBe('zh_CN')
  expect(headers[0]['content-language']).toBe('zh_CN')
  expect(await storedToken(page)).toBe('callback-token')
  await page.reload()
  await expect(page.locator('.studio-shell')).toBeVisible()
  expect(headers).toHaveLength(2)
  expect(headers[1].authorization).toBe('Bearer callback-token')
})

test('无地址参数时按当前登录账号打开后台默认项目页面', async ({ page }) => {
  await seed(page, 'account-token')
  await page.route('**/api/system/user/getInfo', (route) => route.fulfill({ json: info }))
  await page.route('**/api/scada/getCurrentTenantProject', (route) =>
    route.fulfill({
      json: {
        code: 200,
        data: { projectId: 'account-project', projectPageId: 'account-page' },
      },
    }),
  )
  await page.route('**/api/scada/account-project', (route) =>
    route.fulfill({
      json: {
        code: 200,
        data: {
          projectId: 'account-project',
          projectPageId: 'account-page',
          projectName: '账号项目',
        },
      },
    }),
  )
  const projectPage = {
    projectId: 'account-project',
    projectPageId: 'account-page',
    projectPageName: '账号画布',
    parentId: '-1',
    orderNum: 1,
    type: '2',
    deployStatus: '1',
    componentInfo: '',
  }
  await page.route('**/api/projectPage/account-page', (route) =>
    route.fulfill({ json: { code: 200, data: projectPage } }),
  )
  await page.route('**/api/projectPage/getProjectPageTree?**', (route) =>
    route.fulfill({ json: { code: 200, data: [projectPage] } }),
  )
  await page.goto('/')
  await expect(page.locator('.studio-shell')).toBeVisible()
  await expect(page.locator('.canvas-caption')).toContainText('账号画布')
  expect(page.url()).toContain('projectId=account-project')
  expect(page.url()).toContain('projectPageId=account-page')
})

for (const http of [true, false]) {
  test((http ? 'HTTP' : '业务') + ' 401 自动回本地登录页，清理所有旧会话入口', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('kujieEdit-Token', 'old-token')
      sessionStorage.setItem(
        'scada-studio.credentials.v1',
        JSON.stringify({ token: 'old-token', username: 'mqtt-user', password: 'secret' }),
      )
      localStorage.setItem('xutu-studio.project.v1', 'keep-my-project')
    })
    await page.route('**/api/system/user/getInfo', (route) =>
      route.fulfill(
        http
          ? { status: 401, contentType: 'text/plain', body: 'Unauthorized' }
          : { json: { code: 401, msg: 'expired' } },
      ),
    )
    await page.goto('/')
    await expect(page.getByRole('heading', { name: '账号登录', exact: true })).toBeVisible()
    await expect(page.getByText('登录已过期，请重新登录')).toBeVisible()
    // No init script on the return visit: verify the actual cleared origin storage.
    const other = await page.context().newPage()
    await other.goto('/')
    await expect(other.getByRole('heading', { name: '账号登录', exact: true })).toBeVisible()
    expect(await other.evaluate(() => localStorage.getItem('kujieEdit-Token'))).toBeNull()
    expect(await other.evaluate((key) => localStorage.getItem(key), projectKey)).toBe(
      'keep-my-project',
    )
    await other.close()
  })
}

test('未连接 MQTT 也定时续期，新 Token 持久化并自动用于后续接口', async ({ page }) => {
  await page.clock.install()
  await seed(page)
  await mockInfo(page)
  const headers: string[] = []
  const bodies = [
    { code: 200, data: { access_token: 'renewed-token' } },
    { code: 200, data: { token: 'second-token' } },
    { code: 200 },
  ]
  await page.route('**/api/auth/refresh', (route) => {
    headers.push(route.request().headers().authorization)
    return route.fulfill({ json: bodies.shift() })
  })
  await editor(page)
  await page.clock.fastForward(5 * 60 * 1000)
  await expect.poll(() => storedToken(page)).toBe('renewed-token')
  await refresh(page)
  expect(await storedToken(page)).toBe('second-token')
  await refresh(page)
  expect(await storedToken(page)).toBe('second-token')
  expect(headers).toEqual(['Bearer original-token', 'Bearer renewed-token', 'Bearer second-token'])
  let latest = ''
  await page.route('**/api/gateway/list**', (route) => {
    latest = route.request().headers().authorization
    return route.fulfill({ json: { code: 200, rows: [], total: 0 } })
  })
  await page.evaluate(async () => {
    const path = '/src/stores/data-source.ts'
    const { useDataSourceStore } = await import(/* @vite-ignore */ path)
    await useDataSourceStore().api.list('/gateway/list')
  })
  expect(latest).toBe('Bearer second-token')
})

test('刷新网络错误保留登录并重试；校验网络失败时不能进入编辑器', async ({ page }) => {
  await seed(page)
  await page.route('**/api/system/user/getInfo', (route) => route.abort('failed'))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: '账号登录', exact: true })).toBeVisible()
  await expect(page.locator('.studio-shell')).toHaveCount(0)
  expect(await storedToken(page)).toBe('original-token')
  await mockInfo(page)
  await page.getByRole('button', { name: '重新验证' }).click()
  await expect(page.locator('.studio-shell')).toBeVisible()
  await page.route('**/api/auth/refresh', (route) => route.abort('failed'))
  await refresh(page)
  await expect(page.locator('.studio-shell')).toBeVisible()
  expect(await storedToken(page)).toBe('original-token')
  await page.route('**/api/auth/refresh', (route) =>
    route.fulfill({ json: { code: 200, data: 'retry-token' } }),
  )
  await refresh(page)
  expect(await storedToken(page)).toBe('retry-token')
})

test('退出保存当前设计，终止续期；迟到的刷新结果不能恢复会话', async ({ page }) => {
  const visits = await mockLogin(page)
  await seed(page)
  await mockInfo(page)
  let releaseRefresh!: () => void, releaseLogout!: () => void
  const waitRefresh = new Promise<void>((resolve) => {
    releaseRefresh = resolve
  })
  const waitLogout = new Promise<void>((resolve) => {
    releaseLogout = resolve
  })
  let refreshRequested = false,
    logoutRequested = false,
    logoutHeader = ''
  await page.route('**/api/auth/refresh', async (route) => {
    refreshRequested = true
    await waitRefresh
    await route.fulfill({ json: { code: 200, data: { accessToken: 'too-late-token' } } })
  })
  await page.route('**/api/auth/logout', async (route) => {
    logoutRequested = true
    logoutHeader = route.request().headers().authorization
    expect(route.request().method()).toBe('POST')
    expect(route.request().postData()).toBe('null')
    await waitLogout
    await route.fulfill({ json: { code: 200 } })
  })
  await editor(page)
  await page.locator('.page-tabs').getByRole('button', { name: '空白画布', exact: true }).click()
  await page.getByRole('button', { name: '添加矩形', exact: true }).click()
  const point = await page.evaluate(() => {
    const editor = (window as any).meta2d
    const rect = editor.store.active[0].calculative.worldRect
    const bounds = editor.canvas.externalElements.getBoundingClientRect()
    return {
      x: bounds.left + (editor.store.data.x || 0) + rect.x + rect.width / 2,
      y: bounds.top + (editor.store.data.y || 0) + rect.y + rect.height / 2,
    }
  })
  await page.mouse.dblclick(point.x, point.y)
  await page.getByRole('textbox', { name: '显示文本', exact: true }).fill('退出前编辑')
  await page.keyboard.press('Escape')
  await page.locator('.n-dialog').getByRole('button', { name: '确认关闭', exact: true }).click()
  const refreshing = refresh(page)
  await expect.poll(() => refreshRequested).toBe(true)
  const avatar = page.getByRole('button', { name: '用户菜单', exact: true })
  const logout = page.getByRole('menuitem', { name: '退出登录', exact: true })
  await expect(page.locator('.header-actions').getByText('退出登录')).toHaveCount(0)
  await expect(logout).not.toBeVisible()
  await avatar.click()
  await expect(avatar).toHaveAttribute('aria-expanded', 'true')
  await expect(logout).toBeVisible()
  expect(logoutRequested).toBe(false)
  await page.locator('.brand').click()
  await expect(logout).not.toBeVisible()
  await avatar.focus()
  await avatar.press('Enter')
  await expect(logout).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(logout).not.toBeVisible()
  await avatar.click()
  await logout.click()
  await expect.poll(() => logoutRequested).toBe(true)
  await expect(page.locator('.studio-shell')).toHaveCount(0)
  expect(logoutHeader).toBe('Bearer original-token')
  releaseRefresh()
  await refreshing
  expect(await storedToken(page)).toBe('')
  expect(
    await page.evaluate(() => sessionStorage.getItem('scada-studio.credentials.v1')),
  ).toBeNull()
  const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!), projectKey)
  expect(saved.pages[1].data.pens[0].text).toBe('退出前编辑')
  releaseLogout()
  await expect(page.getByRole('heading', { name: '账号登录', exact: true })).toBeVisible()
  expect(visits).toHaveLength(0)
})

test('旧 Token 请求迟到的 401 不会退出已经续期的会话', async ({ page }) => {
  await seed(page)
  await mockInfo(page)
  await mockLogin(page)
  let release!: () => void
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  let requested = false
  await page.route('**/api/gateway/list**', async (route) => {
    expect(route.request().headers().authorization).toBe('Bearer original-token')
    requested = true
    await held
    await route.fulfill({ json: { code: 401 } })
  })
  await page.route('**/api/auth/refresh', (route) =>
    route.fulfill({ json: { code: 200, data: { access_token: 'new-token' } } }),
  )
  await editor(page)
  const oldRequest = page.evaluate(async () => {
    const path = '/src/stores/data-source.ts'
    const { useDataSourceStore } = await import(/* @vite-ignore */ path)
    try {
      await useDataSourceStore().api.list('/gateway/list')
    } catch {
      /* expected rejection */
    }
  })
  await expect.poll(() => requested).toBe(true)
  await refresh(page)
  release()
  await oldRequest
  expect(await storedToken(page)).toBe('new-token')
  await expect(page.locator('.studio-shell')).toBeVisible()
})

test('并发 401 只清理和跳转一次，断开 MQTT 且保留画布', async ({ page }) => {
  const visits = await mockLogin(page)
  await seed(page)
  await mockInfo(page)
  await page.routeWebSocket('ws://localhost:18884/mqtt', (socket) => {
    socket.onMessage((message) => {
      const buffer = Buffer.from(message)
      if (buffer[0] >> 4 === 1) socket.send(Buffer.from([0x20, 2, 0, 0]))
    })
  })
  await page.addInitScript(() => {
    localStorage.setItem(
      'scada-studio.connection.v1',
      JSON.stringify({ mode: 'mqtt', mqttUrl: 'ws://localhost:18884/mqtt' }),
    )
  })
  await editor(page)
  await page.route('**/api/gateway/list**', (route) => route.fulfill({ json: { code: 401 } }))
  await page.route('**/api/point/list**', (route) =>
    route.fulfill({ status: 401, body: 'Unauthorized' }),
  )
  const cleanup: { status: string; token: string }[] = []
  await page.exposeFunction('recordCleanup', (value: { status: string; token: string }) =>
    cleanup.push(value),
  )
  await page.evaluate(async () => {
    const dataPath = '/src/stores/data-source.ts',
      authPath = '/src/stores/auth.ts'
    const { useDataSourceStore } = await import(/* @vite-ignore */ dataPath)
    const { useAuthStore } = await import(/* @vite-ignore */ authPath)
    const source = useDataSourceStore(),
      auth = useAuthStore()
    auth.onSessionEnd(() => {
      void (window as any).recordCleanup({ status: source.status, token: auth.token })
    })
    await source.connect()
  })
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const path = '/src/stores/data-source.ts'
        const { useDataSourceStore } = await import(/* @vite-ignore */ path)
        return useDataSourceStore().status
      }),
    )
    .toBe('connected')
  await page.evaluate(async () => {
    const path = '/src/stores/data-source.ts'
    const { useDataSourceStore } = await import(/* @vite-ignore */ path)
    const source = useDataSourceStore()
    void Promise.allSettled([source.api.list('/gateway/list'), source.api.list('/point/list')])
  })
  await expect(page.getByRole('heading', { name: '账号登录', exact: true })).toBeVisible()
  expect(visits).toHaveLength(0)
  expect(cleanup).toEqual([{ status: 'disconnected', token: '' }])
  const storage = await page.context().storageState()
  const origin = storage.origins.find((item) => item.origin === 'http://localhost:8891')
  expect(origin?.localStorage.some((item) => item.name === projectKey)).toBe(true)
})
