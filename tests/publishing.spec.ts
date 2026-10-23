import { test, expect, type Page } from './fixtures'
import { blankData } from '../src/core/demo'
import type { StudioPage, StudioProject } from '../src/core/types'
import { createEventRule } from '../src/core/behaviors'
import { parseProject } from '../src/core/project'
const P = '2026128374223949826',
  Q = '2026128374223949881',
  R = '2026128374223949882'
function design(id: string, text = '后台设计'): StudioPage {
  return {
    id,
    name: id,
    data: {
      ...blankData(),
      pens: [
        { id: 'shape-' + id, name: 'rectangle', x: 100, y: 100, width: 220, height: 100, text },
      ],
    },
  }
}
function row(id: string, page = design('画布一'), status = '0', projectId = P) {
  return {
    projectId,
    projectPageId: id,
    projectPageName: page.name,
    parentId: '-1',
    orderNum: 1,
    type: '2',
    remark: '保留备注',
    deployStatus: status,
    componentInfo: JSON.stringify({
      schema: 'xutu-studio',
      version: 1,
      id: 'design-project',
      projectId,
      name: '后台项目',
      activePageId: page.id,
      pages: [{ ...page, projectPageId: id }],
    } satisfies StudioProject),
  }
}
async function backend(page: Page, initial = [row(Q)], defaultId = Q) {
  const rows = new Map(initial.map((r) => [r.projectPageId, r]))
  const projects = new Map([
    [P, { projectId: P, projectName: '后台项目', projectPageId: defaultId }],
  ])
  const requests: { method: string; path: string; body: any; authorization?: string }[] = []
  const state = { failStatus: false, failCreateAfterWrite: false, failSave: false, returnId: true, ignoreStatus: false }
  let serial = 0
  await page.route('**/api/**', async (route) => {
    const request = route.request(),
      url = new URL(request.url()),
      path = url.pathname.replace(/^\/api/, ''),
      method = request.method()
    if (path.startsWith('/system/') || path.startsWith('/auth/') || path === '/scada/getProjectAllTenant')
      return route.fallback()
    const body = request.postDataJSON()
    requests.push({ method, path, body, authorization: request.headers().authorization })
    const ok = (data: unknown) =>
      route.fulfill({
        contentType: 'application/json',
        body: JSON.stringify({ code: 200, data }).replace(/"(\d{19})"/g, '$1'),
      })
    const fail = (msg: string) => route.fulfill({ json: { code: 500, msg } })
    if (path.startsWith('/scada/') && method === 'GET')
      return projects.has(path.slice(7)) ? ok(projects.get(path.slice(7))) : fail('项目不存在')
    if (path === '/projectPage/getProjectPageTree')
      return ok(
        [...rows.values()]
          .filter((row) => row.projectId === url.searchParams.get('projectId'))
          .map(({ componentInfo, ...meta }) => meta),
      )
    if (/^\/projectPage\/[\d]+$/.test(path) && method === 'GET')
      return rows.has(path.slice(13)) ? ok(rows.get(path.slice(13))) : fail('页面不存在')
    if (path === '/projectPage' && method === 'POST') {
      const id = String(BigInt('2026128374223950000') + BigInt(++serial))
      rows.set(id, { ...body, projectPageId: id, deployStatus: '0' })
      if (state.failCreateAfterWrite) {
        state.failCreateAfterWrite = false
        return fail('新建响应异常')
      }
      return ok(state.returnId ? { projectPageId: id } : true)
    }
    if (path === '/projectPage' && method === 'PUT') {
      if (state.failSave) {
        state.failSave = false
        return fail('保存失败')
      }
      if (!rows.has(body.projectPageId)) return fail('页面不存在')
      // Generic content updates do not implement the dedicated publication contract.
      const { deployStatus: _ignored, ...content } = body
      rows.set(body.projectPageId, { ...rows.get(body.projectPageId)!, ...content })
      return ok(true)
    }
    if (path === '/projectPage/updateProjectPageStatus' && method === 'PUT') {
      if (state.failStatus) {
        state.failStatus = false
        return fail('发布状态失败')
      }
      if (!state.ignoreStatus)
        for (const id of body.ids) rows.get(id)!.deployStatus = body.deployStatus
      return ok(true)
    }
    if (path === '/scada/setDefaultPage') {
      projects.get(body.projectId)!.projectPageId = body.projectPageId
      return ok(true)
    }
    return fail('未模拟的接口：' + path)
  })
  return { rows, projects, requests, state }
}

async function activeText(page: Page) {
  return page.evaluate(() => (window as any).meta2d?.store.data.pens[0]?.text)
}
async function editText(page: Page, text: string) {
  await page.evaluate((text) => {
    const m = (window as any).meta2d
    m.setValue({ id: m.store.data.pens[0].id, text }, { history: true })
  }, text)
}
async function save(page: Page, shortcut = false) {
  if (shortcut) await page.keyboard.press('Control+s')
  else await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByText('页面已保存并发布', { exact: true })).toBeVisible()
}
async function waitForDraft(page: Page, projectId: string, text: string) {
  await expect.poll(() => page.evaluate((id) =>
    JSON.parse(localStorage.getItem('xutu-studio.project.v1.remote.' + id)!)?.pages[0]?.data.pens[0]?.text,
    projectId,
  )).toBe(text)
}

test('保存依次更新内容和发布状态，长整数 ID 精确，查看页面直接打开后台版本', async ({ page }) => {
  const b = await backend(page)
  await page.goto('/?projectId=' + P + '#/edit?projectPageId=' + Q + '&token=callback-token')
  await expect(page.locator('.canvas-caption')).toContainText('画布一')
  expect(await activeText(page)).toBe('后台设计')
  expect(page.url()).not.toContain('token')
  await expect(page.getByRole('button', { name: '发布', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '查看页面', exact: true })).toHaveCount(0)
  await editText(page, '保存即发布内容')
  await save(page)
  const writes = b.requests.filter((r) => r.method === 'PUT')
  expect(writes.map((r) => r.path)).toEqual(['/projectPage', '/projectPage/updateProjectPageStatus'])
  expect(writes[0].body).toMatchObject({ projectId: P, projectPageId: Q, parentId: '-1', remark: '保留备注' })
  expect(writes[1].body).toEqual({ ids: [Q], deployStatus: '1' })
  expect(b.requests.every((r) => r.authorization === 'Bearer callback-token')).toBe(true)
  const saved = parseProject(b.rows.get(Q)!.componentInfo)
  expect(saved.pages[0].projectPageId).toBe(Q)
  expect(saved.pages[0].data.pens[0].text).toBe('保存即发布内容')
  const link = page.getByRole('button', { name: '查看页面', exact: true })
  expect(await link.getAttribute('href')).toBeNull()
  await link.click()
  const child = page.frameLocator('iframe[title="发布系统"]')
  await expect(child.getByTestId('published-runtime')).toBeVisible()
  const frame = page.frames().find(f => f.url().includes('/preview?'))!
  expect(await frame.evaluate(() => (window as any).meta2d.store.data.pens[0].text)).toBe('保存即发布内容')
  await expect(child.getByRole('button', { name: '保存', exact: true })).toHaveCount(0)
  expect(await frame.evaluate(() => (window as any).meta2d.store.data.locked)).toBe(1)
})

test('新画布 Ctrl+S 自动创建和发布，重试与刷新沿用后台 ID', async ({ page }) => {
  const b = await backend(page, [], '')
  b.state.returnId = false
  await page.goto('/?projectId=' + P)
  await expect(page.locator('.studio-shell')).toBeVisible()
  await save(page, true)
  expect(b.rows.size).toBe(1)
  const id = [...b.rows.keys()][0]
  expect(id).toMatch(/^\d{19}$/)
  expect(b.rows.get(id)!.deployStatus).toBe('1')
  await expect(page).toHaveURL(new RegExp('projectPageId=' + id))
  await page.reload()
  await expect(page.locator('.studio-shell')).toBeVisible()
  await save(page, true)
  expect(b.requests.filter(r => r.path === '/projectPage' && r.method === 'POST')).toHaveLength(1)
  expect(b.requests.filter(r => r.path === '/projectPage/updateProjectPageStatus')).toHaveLength(2)
  expect(b.requests.filter(r => r.path === '/scada/setDefaultPage')).toHaveLength(0)
})

test('自动发布失败保留已保存内容及新 ID，再次保存只更新原页面', async ({ page }) => {
  const b = await backend(page, [], '')
  b.state.failStatus = true
  await page.goto('/?projectId=' + P)
  await expect(page.locator('.studio-shell')).toBeVisible()
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByText(/页面内容已保存，但发布状态更新失败/)).toBeVisible()
  await expect(page.getByText('页面已保存并发布', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '查看页面', exact: true })).toHaveCount(0)
  const id = [...b.rows.keys()][0]
  expect(b.rows.get(id)!.deployStatus).toBe('0')
  const stored = await page.evaluate((p) => JSON.parse(localStorage.getItem('xutu-studio.project.v1.remote.' + p)!), P)
  expect(stored.pages.some((page: StudioPage) => page.projectPageId === id)).toBe(true)
  await save(page)
  expect(b.rows.get(id)!.deployStatus).toBe('1')
  expect(b.requests.filter(r => r.path === '/projectPage' && r.method === 'POST')).toHaveLength(1)
})

test('新建结果不确定时再次保存找回原 ID，不重复创建', async ({ page }) => {
  const b = await backend(page, [], '')
  b.state.failCreateAfterWrite = true
  await page.goto('/?projectId=' + P)
  await expect(page.locator('.studio-shell')).toBeVisible()
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByText('新建响应异常', { exact: true })).toBeVisible()
  await save(page)
  expect(b.requests.filter(r => r.path === '/projectPage' && r.method === 'POST')).toHaveLength(1)
  expect(b.rows.size).toBe(1)
  expect([...b.rows.values()][0].deployStatus).toBe('1')
})

test('项目页面不匹配、无法转换和未发布运行页仍被拦截且不写后台', async ({ page }) => {
  const legacy = row(Q)
  legacy.componentInfo = JSON.stringify({ canvasCfg: null, json: [{ id: 'old-widget' }] })
  const b = await backend(page, [legacy])
  await page.goto('/?projectId=another-project&projectPageId=' + Q)
  await expect(page.getByText(/页面不属于当前项目/)).toBeVisible()
  await page.goto('/?projectId=' + P + '&projectPageId=' + Q)
  await expect(page.locator('.canvas-error')).toContainText('旧版组件格式')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByText('当前画布未成功读取，不能保存到后台', { exact: true })).toBeVisible()
  await page.goto('/preview?projectId=' + P + '&projectPageId=' + Q)
  await expect(page.getByText('该页面尚未发布或已经下架', { exact: true })).toBeVisible()
  expect(b.requests.every(r => r.method === 'GET')).toBe(true)
  expect(b.rows.get(Q)!.componentInfo).toBe(legacy.componentInfo)
})

test('本地自动保存不调用发布接口，草稿隔离且运行页仍读后台内容', async ({ page }) => {
  const P2 = '2026128374223949999', Q2 = '2026128374223950999'
  const b = await backend(page, [row(Q, design('画布一', '已发布版本'), '1')])
  b.projects.set(P2, { projectId: P2, projectName: '第二项目', projectPageId: Q2 })
  b.rows.set(Q2, row(Q2, design('第二项目页面', '第二项目内容'), '1', P2))
  await page.goto('/?projectId=' + P + '&pageId=' + Q)
  await expect(page.locator('.canvas-caption')).toContainText('画布一')
  await editText(page, '仅自动保存的草稿')
  await waitForDraft(page, P, '仅自动保存的草稿')
  expect(b.requests.every(r => r.method === 'GET')).toBe(true)
  await page.goto('/?projectId=' + P2)
  await expect(page.locator('.canvas-caption')).toContainText('第二项目页面')
  expect(await activeText(page)).toBe('第二项目内容')
  await page.goto('/?projectId=' + P + '&projectPageId=' + Q)
  await expect.poll(() => activeText(page)).toBe('仅自动保存的草稿')
  await page.goto('/preview?projectId=' + P + '&projectPageId=' + Q)
  await expect(page.getByTestId('published-runtime')).toBeVisible()
  expect(await activeText(page)).toBe('已发布版本')
})

test('运行页事件沿用原页面 ID 跳转，后台下架后再次访问被阻止', async ({ page }) => {
  const a = design('page-a', '前往第二页'), c = design('page-b', '第二页内容')
  ;(a.data.pens[0] as any).studioEvents = [{ ...createEventRule('jump'), action: 'navigate', pageId: c.id }]
  const b = await backend(page, [row(Q, a, '1'), row(R, c, '1'), row('2026128374223949883', design('未发布页'), '0')])
  await page.goto('/#/preview?projectId=' + P + '&projectPageId=' + Q)
  await expect(page.getByTestId('published-runtime')).toBeVisible()
  const point = await page.evaluate(() => {
    const m = (window as any).meta2d, rect = m.store.data.pens[0].calculative.worldRect
    const box = m.canvas.externalElements.getBoundingClientRect()
    return { x: box.left + m.store.data.x + rect.x + rect.width / 2, y: box.top + m.store.data.y + rect.y + rect.height / 2 }
  })
  await page.mouse.click(point.x, point.y)
  await expect.poll(() => activeText(page)).toBe('第二页内容')
  expect(page.url()).toContain('projectPageId=' + R)
  b.rows.get(R)!.deployStatus = '0'
  await page.goto('/preview?projectId=' + P + '&projectPageId=' + R)
  await expect(page.getByText('该页面尚未发布或已经下架', { exact: true })).toBeVisible()
  expect(b.requests.every(r => r.method === 'GET')).toBe(true)
})

test('内容保存失败不会调用发布接口，再次保存成功后才发布', async ({ page }) => {
  const b = await backend(page)
  b.state.failSave = true
  await page.goto('/?projectId=' + P + '&projectPageId=' + Q)
  await expect(page.locator('.studio-shell')).toBeVisible()
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByText('保存未完成：保存失败', { exact: true })).toBeVisible()
  expect(b.requests.filter(r => r.path === '/projectPage/updateProjectPageStatus')).toHaveLength(0)
  expect(b.rows.get(Q)!.deployStatus).toBe('0')
  await save(page)
  expect(b.rows.get(Q)!.deployStatus).toBe('1')
})

test('截图中的未发布页面返回编辑器后只需保存即可查看运行页', async ({ page }) => {
  const b = await backend(page)
  await page.goto('/preview?projectId=' + P + '&projectPageId=' + Q)
  await expect(page.getByText('该页面尚未发布或已经下架', { exact: true })).toBeVisible()
  await page.getByRole('link', { name: '进入编辑器', exact: true }).click()
  await expect(page.locator('.canvas-caption')).toContainText('画布一')
  await editText(page, '保存后查看的内容')
  await save(page)
  expect(b.rows.get(Q)!.deployStatus).toBe('1')
  await expect(page.getByRole('button', { name: '发布', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: '查看页面', exact: true }).click()
  await expect(page.frameLocator('iframe[title="发布系统"]').getByTestId('published-runtime')).toBeVisible()
  const frame = page.frames().find(f => f.url().includes('/preview?'))!
  expect(await frame.evaluate(() => (window as any).meta2d.store.data.pens[0].text)).toBe('保存后查看的内容')
})

test('发布接口成功但详情仍未发布时不误报保存并发布成功', async ({ page }) => {
  const b = await backend(page)
  b.state.ignoreStatus = true
  await page.goto('/?projectId=' + P + '&projectPageId=' + Q)
  await expect(page.locator('.studio-shell')).toBeVisible()
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByText(/后台尚未确认发布/)).toBeVisible()
  await expect(page.getByText('页面已保存并发布', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '查看页面', exact: true })).toHaveCount(0)
  b.state.ignoreStatus = false
  await save(page)
})

test('后台已下架的页面手动保存后自动重新发布，仅发布当前画布', async ({ page }) => {
  const b = await backend(page, [row(Q, design('画布一'), '0'), row(R, design('画布二'), '0')])
  await page.goto('/?projectId=' + P + '&projectPageId=' + Q)
  await expect(page.locator('.studio-shell')).toBeVisible()
  await editText(page, '重新保存并发布的内容')
  await save(page)
  expect(b.rows.get(Q)!.deployStatus).toBe('1')
  expect(b.rows.get(R)!.deployStatus).toBe('0')
  expect(b.requests.find(r => r.path === '/projectPage/updateProjectPageStatus')!.body).toEqual({ ids: [Q], deployStatus: '1' })
  await page.getByRole('button', { name: '查看页面', exact: true }).click()
  await expect(page.frameLocator('iframe[title="发布系统"]').getByTestId('published-runtime')).toBeVisible()
  const frame = page.frames().find(f => f.url().includes('/preview?'))!
  expect(await frame.evaluate(() => (window as any).meta2d.store.data.pens[0].text)).toBe('重新保存并发布的内容')
})
