import { test, expect, type Page } from './fixtures'
import type { StudioProject } from '../src/core/types'
import { blankData } from '../src/core/demo'
import { parseProject } from '../src/core/project'
const P = '2026128374223949826',
  Q = '2026128374223949827',
  R = '2026128374223949828'
const PAGE = '2026128374223949901'
const TINY_PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADggGOS4n9jwAAAABJRU5ErkJggg=='
function project(id: string, name: string) {
  return {
    projectId: id,
    projectPageId: '',
    name,
    projectType: '0',
    enableStatus: '0',
    deployStatus: '1',
    deployInfo: '',
    remark: '',
    thumbnailOssId: '2026128374223949991',
    componentInfo: 'preserve-project-data',
  }
}
function pageRecord(projectId: string, id: string, text: string) {
  const design = {
    id: 'canvas-' + id,
    projectPageId: id,
    name: text,
    data: {
      ...blankData(),
      pens: [{ id: 'shape-' + id, name: 'rectangle', x: 50, y: 50, width: 100, height: 100, text }],
    },
  }
  return {
    projectId,
    projectPageId: id,
    projectPageName: text,
    parentId: '-1',
    orderNum: 1,
    type: '2',
    deployStatus: '0',
    componentInfo: JSON.stringify({
      schema: 'xutu-studio',
      version: 1,
      id: 'remote-' + projectId,
      projectId,
      name: text,
      activePageId: design.id,
      pages: [design],
    } satisfies StudioProject),
  }
}
async function backend(page: Page) {
  const projects = new Map([
    [P, project(P, '楼控项目')],
    [Q, project(Q, '工厂项目')],
  ])
  const pages = new Map<string, any>()
  const requests: {
    path: string
    method: string
    body: any
    query: Record<string, string>
    auth?: string
  }[] = []
  const state = { failList: false, failSave: false, failDetail: '', createDelay: 0, listDelay: 0 }
  await page.route('**/api/**', async (route) => {
    const request = route.request(),
      url = new URL(request.url()),
      path = url.pathname.replace(/^\/api/, ''),
      method = request.method()
    if (path.startsWith('/system/') || path.startsWith('/auth/')) return route.fallback()
    if (path === '/scada/getProjectAllTenant')
      return route.fulfill({ json: { code: 200, data: { tenantEnabled: false, voList: [] } } })
    const body = request.postDataJSON()
    requests.push({
      path,
      method,
      body,
      query: Object.fromEntries(url.searchParams),
      auth: request.headers().authorization,
    })
    const ok = (data: unknown) =>
      route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ code: 200, data }).replace(/"(\d{19})"/g, '$1'),
      })
    const fail = (msg: string) => route.fulfill({ json: { code: 500, msg } })
    if (path === '/scada/list') {
      if (state.failList) return fail('项目列表读取失败')
      const rows = [...projects.values()].filter(
        (row) =>
          row.name.includes(url.searchParams.get('name') ?? '') &&
          (!url.searchParams.get('projectType') ||
            row.projectType === url.searchParams.get('projectType')) &&
          (!url.searchParams.get('deployStatus') ||
            row.deployStatus === url.searchParams.get('deployStatus')),
      )
      const start = (Number(url.searchParams.get('pageNum')) - 1) * 12
      const data = { rows: rows.slice(start, start + 12), total: rows.length }
      if (state.listDelay) await new Promise((resolve) => setTimeout(resolve, state.listDelay))
      return ok(data)
    }
    if (path === '/scada' && method === 'POST') {
      if (state.failSave) return fail('项目名称已存在')
      if (state.createDelay) await new Promise((resolve) => setTimeout(resolve, state.createDelay))
      projects.set(R, { ...project(R, body.name), ...body })
      return ok(true) // Original create contract returns void / success, not an ID.
    }
    if (path === '/scada' && method === 'PUT') {
      if (state.failSave) return fail('修改失败')
      projects.set(body.projectId, { ...projects.get(body.projectId)!, ...body })
      return ok(true)
    }
    if (['/scada/updateProjectStatus', '/scada/updateDeployStatus'].includes(path)) {
      for (const id of body.ids) {
        const row = projects.get(id)!
        if (path.endsWith('updateProjectStatus')) row.enableStatus = body.status
        else row.deployStatus = body.status
      }
      return ok(true)
    }
    if (/^\/scada\/\d+$/.test(path)) {
      const id = path.slice(7)
      if (method === 'DELETE') {
        projects.delete(id)
        return ok(true)
      }
      if (id === state.failDetail) return fail('项目详情不可用')
      return projects.has(id) ? ok(projects.get(id)) : fail('项目不存在')
    }
    if (path === '/projectPage/getProjectPageTree')
      return ok(
        [...pages.values()].filter((row) => row.projectId === url.searchParams.get('projectId')),
      )
    if (/^\/projectPage\/\d+$/.test(path))
      return pages.has(path.slice(13)) ? ok(pages.get(path.slice(13))) : fail('页面不存在')
    if (path === '/projectPage' && method === 'POST') {
      pages.set(PAGE, { ...body, projectPageId: PAGE })
      return ok({ projectPageId: PAGE })
    }
    if (path === '/projectPage' && method === 'PUT') {
      pages.set(body.projectPageId, { ...pages.get(body.projectPageId), ...body })
      return ok(true)
    }
    if (path === '/projectPage/updateProjectPageStatus') {
      for (const id of body.ids) pages.get(id).deployStatus = body.deployStatus
      return ok(true)
    }
    return fail('未模拟接口 ' + path)
  })
  return { projects, pages, requests, state }
}
async function manager(page: Page) {
  await page.getByRole('button', { name: '项目', exact: true }).click()
  await expect(page.locator('.project-manager')).toBeVisible()
  await expect(page.locator('.project-list')).toHaveAttribute('aria-busy', 'false')
}
const card = (page: Page, name: string) =>
  page.getByRole('article', { name: '项目：' + name, exact: true })
async function select(page: Page, label: string, value: string) {
  await page.getByLabel(label, { exact: true }).click()
  await page.locator('.n-base-select-option').filter({ hasText: value }).click()
}
test('项目列表分页搜索、状态筛选、重试，保留长整数 ID', async ({ page }) => {
  const b = await backend(page)
  for (let i = 0; i < 13; i++) {
    const id = String(BigInt(R) + BigInt(i + 1))
    b.projects.set(id, project(id, '补充项目' + i))
  }
  b.projects.get(Q)!.projectType = '1'
  b.projects.get(Q)!.deployStatus = '0'
  await page.goto('/')
  await manager(page)
  await expect(page.getByText('共 15 个项目')).toBeVisible()
  await expect(page.locator('.project-card')).toHaveCount(12)
  await page.locator('.project-pagination').getByText('2', { exact: true }).click()
  await expect(page.locator('.project-card')).toHaveCount(3)
  await page.getByRole('textbox', { name: '搜索项目', exact: true }).fill('工厂')
  await page.getByRole('button', { name: '搜索', exact: true }).click()
  await expect(card(page, '工厂项目')).toBeVisible()
  await expect(page.locator('.project-card')).toHaveCount(1)
  const req = b.requests.filter((r) => r.path === '/scada/list').at(-1)!
  expect(req.query).toMatchObject({ name: '工厂', pageNum: '1', pageSize: '12' })
  await select(page, '筛选项目类型', '大屏项目')
  await select(page, '筛选发布状态', '已发布')
  await page.getByRole('button', { name: '搜索', exact: true }).click()
  await expect
    .poll(() => b.requests.filter((r) => r.path === '/scada/list').at(-1)!.query.projectType)
    .toBe('1')
  b.state.failList = true
  await page.getByRole('button', { name: '刷新', exact: true }).click()
  await expect(page.getByText('项目列表读取失败')).toBeVisible()
  b.state.failList = false
  await page.getByRole('button', { name: '重新读取', exact: true }).click()
  await expect(card(page, '工厂项目')).toBeVisible()
  expect(b.requests.every((r) => r.auth === 'Bearer test-session-token')).toBe(true)
})

test('新建沿用原字段，成功但无返回 ID 时从列表进入设计并保存到新项目', async ({ page }) => {
  const b = await backend(page)
  b.state.createDelay = 300
  await page.goto('/')
  await manager(page)
  await page.getByRole('button', { name: '新建项目', exact: true }).click()
  await page.getByRole('button', { name: '创建项目', exact: true }).click()
  await expect(page.getByText('请填写项目名称', { exact: true })).toBeVisible()
  expect(b.requests.filter((r) => r.path === '/scada' && r.method === 'POST')).toHaveLength(0)
  await page.getByRole('textbox', { name: '项目名称', exact: true }).fill('  智慧校园  ')
  await select(page, '项目类型', '大屏项目')
  await page.getByRole('textbox', { name: '项目备注' }).fill('校园能源总览')
  await page.getByRole('textbox', { name: '部署信息' }).fill('监控中心')
  await page.screenshot({ path: 'D:/Temp/scada-project-form.png', fullPage: true })
  await page.getByRole('button', { name: '创建项目', exact: true }).dblclick()
  await expect(card(page, '智慧校园')).toBeVisible()
  const creates = b.requests.filter((r) => r.path === '/scada' && r.method === 'POST')
  expect(creates).toHaveLength(1)
  expect(creates[0].body).toEqual({
    name: '智慧校园',
    projectType: '1',
    enableStatus: '0',
    deployStatus: '1',
    deployInfo: '监控中心',
    remark: '校园能源总览',
  })
  await page.screenshot({ path: 'D:/Temp/scada-project-manager.png', fullPage: true })
  await card(page, '智慧校园').getByRole('button', { name: '进入设计' }).click()
  await expect(page.locator('.studio-shell')).toBeVisible()
  await expect(page).toHaveURL(new RegExp('projectId=' + R))
  expect(page.url()).not.toContain('token')
  expect(await page.evaluate(() => (window as any).meta2d.store.data.pens.length)).toBe(0)
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByText('页面已保存并发布')).toBeVisible()
  await expect.poll(() => b.pages.has(PAGE)).toBe(true)
  expect(b.pages.get(PAGE).projectId).toBe(R)
  expect(b.pages.get(PAGE).projectPageId).toBe(PAGE)
  expect(b.pages.get(PAGE).deployStatus).toBe('1')
})

test('项目有默认页面 ID 但页面详情为空时进入项目并保存新页面', async ({ page }) => {
  const b = await backend(page)
  b.projects.get(P)!.projectPageId = PAGE
  await page.goto('/?projectId=' + P + '&projectPageId=' + PAGE)
  await expect(page.locator('.studio-shell')).toBeVisible()
  await expect(page.locator('.canvas-caption')).toContainText('空白画布')
  expect(await page.evaluate(() => (window as any).meta2d.store.data.pens.length)).toBe(0)
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByText('页面已保存并发布')).toBeVisible()
  expect(b.pages.get(PAGE).projectId).toBe(P)
  expect(b.pages.get(PAGE).projectPageId).toBe(PAGE)
  expect(b.pages.get(PAGE).deployStatus).toBe('1')
})

test('旧编辑器页面自动转换为新画布并可保存', async ({ page }) => {
  const b = await backend(page)
  const legacy = pageRecord(P, PAGE, 'AHU')
  legacy.componentInfo = JSON.stringify({
    canvasCfg: {
      width: 1920,
      height: 1080,
      color: '#ffffff',
      img: TINY_PNG,
    },
    gridCfg: { enabled: false, align: true, size: 10 },
    json: [
      {
        id: 'old-image',
        title: 'G1.png',
        type: 'img',
        binfo: { left: 840, top: 240, width: 163, height: 170, angle: 0 },
        lock: false,
        hide: false,
        opacity: 1,
        props: {
          data: [{ src: TINY_PNG, thumbnail: TINY_PNG }],
          modelValue: 0,
        },
        tag: 'old-resource',
        events: [],
        binds: [],
      },
    ],
  })
  const legacyContent = JSON.parse(legacy.componentInfo)
  legacyContent.json.push({
    id: 'old-table',
    title: '旧点位表格',
    type: 'vue',
    tag: 'sys-table-vue',
    binfo: { left: 50, top: 60, width: 560, height: 340 },
    props: {
      tableRows: {
        val: [
          {
            prop: 'status',
            label: '状态',
            cellType: 'image',
            imageMappings: [{ value: '0', imageUrl: TINY_PNG }],
          },
        ],
      },
      tableData: { val: [{ status: '1988479805572857858' }] },
    },
    binds: [
      {
        bind_attr: 'props.tableData.val[0].status',
        bind_point_id: '1988479805572857858',
        bind_gateway_id: 'gateway',
        clickOutput: { dispatchType: 'switch', action: 'toggle' },
      },
    ],
  })
  legacy.componentInfo = JSON.stringify(legacyContent)
  b.pages.set(PAGE, legacy)
  b.projects.get(P)!.projectPageId = PAGE
  await page.goto('/?projectId=' + P + '&projectPageId=' + PAGE)
  await expect(page.locator('.canvas-caption')).toContainText('AHU')
  await expect(page.locator('.canvas-error')).toHaveCount(0)
  const converted = await page.evaluate(() => {
    const data = (window as any).meta2d.store.data
    const pen = data.pens[0]
    return {
      width: data.width,
      height: data.height,
      bkImage: data.bkImage,
      pen: {
        id: pen.id,
        name: pen.name,
        image: pen.image,
        x: pen.x,
        y: pen.y,
        width: pen.width,
        height: pen.height,
      },
    }
  })
  expect(converted).toMatchObject({
    width: 1920,
    height: 1080,
    bkImage: TINY_PNG,
    pen: {
      id: 'old-image',
      name: 'rectangle',
      image: TINY_PNG,
    },
  })
  for (const value of [converted.pen.x, converted.pen.y, converted.pen.width, converted.pen.height])
    expect(Number.isFinite(value)).toBe(true)
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByText('页面已保存并发布')).toBeVisible()
  const saved = parseProject(b.pages.get(PAGE).componentInfo)
  expect(saved.projectId).toBe(P)
  expect(saved.pages[0].projectPageId).toBe(PAGE)
  expect(saved.pages[0].data.pens[0]).toMatchObject({
    id: 'old-image',
    name: 'rectangle',
    image: TINY_PNG,
  })
  expect(saved.pages[0].data.pens[1]).toMatchObject({
    id: 'old-table',
    name: 'studioWidget',
    widget: {
      kind: 'table',
      columns: [{ key: 'status', cellType: 'image', imageMappings: [{ imageUrl: TINY_PNG }] }],
      rows: [{ status: '1988479805572857858' }],
      tableCells: [
        {
          row: 0,
          key: 'status',
          binding: { pointId: '1988479805572857858', source: 'mqtt', gatewayId: 'gateway' },
          clickOutput: { dispatchType: 'switch' },
        },
      ],
    },
  })
})

test('编辑保留项目元数据，启用发布及删除调用原接口', async ({ page }) => {
  const b = await backend(page)
  await page.goto('/')
  await manager(page)
  await card(page, '工厂项目').getByRole('button', { name: '编辑信息' }).click()
  await expect(page.getByRole('textbox', { name: '项目名称', exact: true })).toHaveValue('工厂项目')
  await page.getByRole('textbox', { name: '项目名称', exact: true }).fill('新工厂')
  b.state.failSave = true
  await page.getByRole('button', { name: '保存项目', exact: true }).click()
  await expect(page.getByText('修改失败', { exact: true })).toBeVisible()
  await expect(page.getByRole('textbox', { name: '项目名称', exact: true })).toHaveValue('新工厂')
  b.state.failSave = false
  await page.getByRole('button', { name: '保存项目', exact: true }).click()
  await expect(card(page, '新工厂')).toBeVisible()
  expect(b.requests.filter((r) => r.method === 'PUT').at(-1)!.body).toMatchObject({
    projectId: Q,
    name: '新工厂',
    thumbnailOssId: '2026128374223949991',
    componentInfo: 'preserve-project-data',
  })
  for (const [label, path] of [
    ['禁用项目', '/scada/updateProjectStatus'],
    ['发布项目', '/scada/updateDeployStatus'],
  ]) {
    await page.getByRole('button', { name: '新工厂的更多操作' }).click()
    await page.getByText(label, { exact: true }).click()
    await page.getByRole('button', { name: '确认', exact: true }).click()
    await expect.poll(() => b.requests.filter((r) => r.path === path).length).toBe(1)
    expect(b.requests.find((r) => r.path === path)!.body).toEqual({
      ids: [Q],
      status: label === '禁用项目' ? '1' : '0',
    })
    await expect(page.locator('.n-dialog')).toHaveCount(0)
  }
  await page.getByRole('button', { name: '新工厂的更多操作' }).click()
  await page.getByText('删除项目', { exact: true }).click()
  expect(b.requests.filter((r) => r.method === 'DELETE')).toHaveLength(0)
  await page.getByRole('button', { name: '确认', exact: true }).click()
  await expect(card(page, '新工厂')).toHaveCount(0)
  expect(b.requests.find((r) => r.method === 'DELETE')!.path).toBe('/scada/' + Q)
})

test('切换项目保留独立草稿与页面 ID，失败可返回列表，刷新继续恢复', async ({ page }) => {
  const b = await backend(page),
    SECOND = '2026128374223949902'
  b.pages.set(PAGE, pageRecord(P, PAGE, '楼控画布'))
  b.pages.set(SECOND, pageRecord(Q, SECOND, '工厂画布'))
  b.projects.get(P)!.projectPageId = PAGE
  b.projects.get(Q)!.projectPageId = SECOND
  await page.goto('/?projectId=' + P + '&projectPageId=' + PAGE)
  await expect(page.locator('.canvas-caption')).toContainText('楼控画布')
  await page.evaluate(() => {
    const m = (window as any).meta2d
    m.setValue({ id: m.store.data.pens[0].id, text: '未发布草稿' }, { history: true })
  })
  await manager(page)
  b.state.failDetail = Q
  await card(page, '工厂项目').getByRole('button', { name: '进入设计' }).click()
  await expect(page.getByText('项目详情不可用', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: '项目管理', exact: true }).click()
  await expect(card(page, '楼控项目')).toBeVisible()
  b.state.failDetail = ''
  await card(page, '工厂项目').getByRole('button', { name: '进入设计' }).click()
  await expect(page.locator('.canvas-caption')).toContainText('工厂画布')
  expect(page.url()).toContain('projectPageId=' + SECOND)
  expect(await page.evaluate(() => (window as any).meta2d.store.data.pens[0].text)).toBe('工厂画布')
  await manager(page)
  await card(page, '楼控项目').getByRole('button', { name: '进入设计' }).click()
  await expect(page.locator('.canvas-caption')).toContainText('楼控画布')
  expect(await page.evaluate(() => (window as any).meta2d.store.data.pens[0].text)).toBe(
    '未发布草稿',
  )
  await page.reload()
  await expect(page.locator('.canvas-caption')).toContainText('楼控画布')
  expect(await page.evaluate(() => (window as any).meta2d.store.data.pens[0].text)).toBe(
    '未发布草稿',
  )
  expect(b.requests.filter((r) => r.method !== 'GET')).toHaveLength(0)
})

test('列表迟到响应不能覆盖新的查询，创建失败保留表单', async ({ page }) => {
  const b = await backend(page)
  await page.goto('/')
  await manager(page)
  b.state.listDelay = 450
  await page.getByRole('textbox', { name: '搜索项目', exact: true }).fill('楼控')
  await page.getByRole('button', { name: '搜索', exact: true }).click()
  await expect.poll(() => b.requests.some((r) => r.query.name === '楼控')).toBe(true)
  b.state.listDelay = 0
  await page.getByRole('textbox', { name: '搜索项目', exact: true }).fill('工厂')
  await page.getByRole('button', { name: '搜索', exact: true }).click()
  await expect(card(page, '工厂项目')).toBeVisible()
  await page.waitForTimeout(550)
  await expect(card(page, '楼控项目')).toHaveCount(0)
  await page.getByRole('button', { name: '新建项目', exact: true }).click()
  await page.getByRole('textbox', { name: '项目名称', exact: true }).fill('冲突名称')
  b.state.failSave = true
  await page.getByRole('button', { name: '创建项目', exact: true }).click()
  await expect(page.getByText('项目名称已存在')).toBeVisible()
  await expect(page.getByRole('textbox', { name: '项目名称', exact: true })).toHaveValue('冲突名称')
})

test('本地保存失败时不切换项目，项目接口 401 沿用登录失效处理', async ({ page }) => {
  await backend(page)
  await page.goto('/')
  await expect(page.locator('.studio-shell')).toBeVisible()
  await page.evaluate(() => {
    const original = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith('xutu-studio.project.v1'))
        throw new DOMException('Quota exceeded', 'QuotaExceededError')
      return original.call(this, key, value)
    }
  })
  await page.getByRole('button', { name: '项目', exact: true }).click()
  await expect(page.getByText('本地保存失败，请导出 JSON 备份项目')).toBeVisible()
  await expect(page.locator('.project-manager')).toHaveCount(0)
  await page.reload()
  await expect(page.locator('.studio-shell')).toBeVisible()
  await page.route('**/api/scada/list*', (route) => route.fulfill({ json: { code: 401 } }))
  await page.getByRole('button', { name: '项目', exact: true }).click()
  await expect(page.getByRole('heading', { name: '账号登录', exact: true })).toBeVisible()
  await expect(page.getByText('登录已过期，请重新登录')).toBeVisible()
})
