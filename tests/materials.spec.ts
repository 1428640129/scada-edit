import { test, expect, type Page } from './fixtures'
import { readFile } from 'node:fs/promises'

const C = '2026128374223949826'
const F = '2026128374223949827'
const R = '2026128374223949828'
const O = '2026128374223949829'
const G = '2026128374223949830'
const GIF = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=='
const svg =
  '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="120" viewBox="0 0 160 120"><rect x="15" y="50" width="130" height="50" rx="8" fill="#527bbb"/><circle cx="55" cy="56" r="32" fill="#8aacda"/><path d="M55 36v40m-20-20h40" stroke="white" stroke-width="5"/></svg>'
async function setup(page: Page, initiallyUnavailable = false) {
  const requests: {
    path: string
    query: Record<string, string>
    authorization?: string
    clientid?: string
    'accept-language'?: string
    'content-language'?: string
  }[] = []
  const state = {
    fail: initiallyUnavailable,
    folderFail: false,
    ossFail: false,
    version: '1',
    defer: undefined as Promise<void> | undefined,
  }
  await page.route('**/api/resourceClassification/list?**', (route) => {
    const url = new URL(route.request().url())
    requests.push({
      path: url.pathname,
      query: Object.fromEntries(url.searchParams),
      ...route.request().headers(),
    })
    if (state.fail)
      return route.fulfill({ status: 500, json: { code: 500, msg: '素材服务暂时不可用' } })
    // Numeric 19-digit IDs intentionally remain raw JSON numbers.
    return route.fulfill({
      contentType: 'application/json',
      body:
        '{"code":200,"rows":[{"classificationId":' +
        C +
        ',"classificationName":"泵与设备"}],"total":1}',
    })
  })
  await page.route('**/api/resource/list?**', (route) => {
    const url = new URL(route.request().url())
    requests.push({
      path: url.pathname,
      query: Object.fromEntries(url.searchParams),
      ...route.request().headers(),
    })
    const parent = url.searchParams.get('parentId')
    if (parent === F && state.folderFail)
      return route.fulfill({ status: 503, json: { code: 503, msg: '文件夹加载失败' } })
    const rows =
      parent === '-1'
        ? [
            { resourceId: F, resourceName: '水泵文件夹', catalogType: '1' },
            {
              resourceId: R,
              resourceName: '离心泵',
              catalogType: '2',
              ossId: O,
              ossIdUrl: 'http://127.0.0.1:8891/material-test/pump.svg?version=old',
              thumbnailBase64: 'http://localhost:8891/material-test/thumbnail.svg',
            },
            {
              resourceId: G,
              resourceName: 'a.gif',
              catalogType: '2',
              thumbnailBase64: GIF,
            },
          ]
        : parent === F
        ? [{ resourceId: F + '0', resourceName: '空文件夹', catalogType: '1' }]
        : []
    return route.fulfill({ json: { code: 200, rows, total: rows.length } })
  })
  await page.route('**/api/resource/oss/listByIds/**', async (route) => {
    const url = new URL(route.request().url())
    requests.push({ path: url.pathname, query: {}, ...route.request().headers() })
    if (state.defer) await state.defer
    if (state.ossFail) return route.fulfill({ status: 503, json: { code: 503 } })
    return route.fulfill({
      contentType: 'application/json',
      body:
        '{"code":200,"data":[{"ossId":' +
        O +
        ',"url":"http://127.0.0.1:8891/material-test/pump.svg?version=' +
        state.version +
        '"}]}',
    })
  })
  // No CORS response headers: same plain-image behavior as the old material palette.
  await page.route('**/material-test/*.svg*', (route) =>
    route.fulfill({ contentType: 'image/svg+xml', body: svg }),
  )
  await page.goto('/')
  await page.locator('.page-tabs').getByRole('button', { name: '空白画布', exact: true }).click()
  await page.getByRole('button', { name: '素材面板', exact: true }).click()
  if (!initiallyUnavailable) {
    await expect(page.getByRole('button', { name: '泵与设备分类', exact: true })).toHaveAttribute(
      'aria-expanded',
      'false',
    )
    await page.getByRole('button', { name: '展开全部素材分类', exact: true }).click()
  }
  return { requests, state }
}
async function pens(page: Page) {
  return page.evaluate(() => (window as any).meta2d?.data().pens ?? [])
}
test('素材入口使用原接口分类与文件夹，图片可点击、拖拽、保存导入及更新地址', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const { requests, state } = await setup(page)
  await expect(page.getByRole('button', { name: '设备面板', exact: true })).toHaveCount(0)
  await expect(page.locator('.library .panel-heading')).toHaveText('素材库')
  const pump = page.getByRole('button', { name: '添加素材 离心泵', exact: true })
  await expect(pump).toBeVisible()
  const gifThumbnail = page
    .getByRole('button', { name: '添加素材 a.gif', exact: true })
    .locator('img')
  await expect(gifThumbnail).toHaveAttribute('src', GIF)
  await expect.poll(() => gifThumbnail.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(1)
  expect(requests.find((request) => request.path.includes('Classification'))).toMatchObject({
    query: { classificationType: '1' },
    authorization: 'Bearer test-session-token',
    clientid: 'e5cd7e4891bf95d1d19206ce24a7b32e',
    'accept-language': 'zh_CN',
    'content-language': 'zh_CN',
  })
  expect(requests.find((request) => request.path === '/api/resource/list')?.query).toMatchObject({
    classificationId: C,
    parentId: '-1',
  })
  await page.getByRole('button', { name: '打开文件夹 水泵文件夹', exact: true }).click()
  await page.getByRole('button', { name: '打开文件夹 空文件夹', exact: true }).click()
  await expect(page.locator('.material-library')).toContainText('此文件夹为空')
  await page.getByRole('button', { name: '泵与设备返回上级' }).click()
  await expect(page.getByRole('button', { name: '打开文件夹 空文件夹', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '泵与设备返回上级' }).click()
  await pump.click()
  await expect.poll(async () => (await pens(page)).length).toBe(1)
  expect((await pens(page))[0]).toMatchObject({
    label: '离心泵',
    image: 'http://127.0.0.1:8891/material-test/pump.svg?version=1',
    studioResource: { resourceId: R, ossId: O },
  })
  expect((await pens(page))[0].width / (await pens(page))[0].height).toBeCloseTo(4 / 3)
  await expect
    .poll(() =>
      page.evaluate(
        () => !!(window as any).meta2d.store.data.pens[0].calculative.img?.naturalWidth,
      ),
    )
    .toBe(true)
  await pump.dragTo(page.getByTestId('meta2d-canvas'), { targetPosition: { x: 380, y: 320 } })
  await expect.poll(async () => (await pens(page)).length).toBe(2)
  await page.getByRole('textbox', { name: '搜索素材', exact: true }).fill('不存在')
  await expect(pump).toHaveCount(0)
  await page.getByRole('textbox', { name: '搜索素材', exact: true }).fill('泵')
  await expect(pump).toBeVisible()
  await page.getByRole('button', { name: '保存', exact: true }).click()
  state.version = '2'
  await page.reload()
  await expect.poll(async () => (await pens(page))?.[0]?.image).toContain('version=2')
  expect((await pens(page))[1].studioResource).toEqual({ resourceId: R, ossId: O })
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出', exact: true }).click()
  const backup = await readFile((await (await downloadPromise).path())!, 'utf8')
  state.version = '3'
  await page.locator('input[accept=".json,application/json"]').setInputFiles({
    name: 'materials.json',
    mimeType: 'application/json',
    buffer: Buffer.from(backup),
  })
  await page.getByRole('button', { name: '打开项目', exact: true }).click()
  await expect.poll(async () => (await pens(page))[0]?.image).toContain('version=3')
  await page.getByRole('button', { name: '素材面板', exact: true }).click()
  await page.getByRole('button', { name: '展开全部素材分类', exact: true }).click()
  await expect(pump).toBeVisible()
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect(pump).toBeDisabled()
  await expect(pump).toHaveAttribute('draggable', 'false')
  await page.getByRole('button', { name: '返回编辑', exact: true }).click()
  state.ossFail = true
  await page.reload()
  await expect.poll(async () => (await pens(page))?.[0]?.image).toContain('version=3')
  expect(errors).toEqual([])
})

test('素材加载失败可重试，文件夹请求使用新 Token，异步添加不会串到其他画布', async ({ page }) => {
  const { state, requests } = await setup(page, true)
  const pump = page.getByRole('button', { name: '添加素材 离心泵', exact: true })
  await expect(page.getByRole('alert')).toContainText('素材服务暂时不可用')
  state.fail = false
  await page.getByRole('button', { name: '重试', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await page.getByRole('button', { name: '展开全部素材分类', exact: true }).click()
  await expect(pump).toBeVisible()
  await page.evaluate(async () => {
    const modulePath = '/src/stores/auth.ts'
    const { useAuthStore } = await import(/* @vite-ignore */ modulePath)
    useAuthStore().token = 'renewed-material-token'
  })
  state.folderFail = true
  await page.getByRole('button', { name: '打开文件夹 水泵文件夹', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('文件夹加载失败')
  expect(requests.at(-1)?.authorization).toBe('Bearer renewed-material-token')
  state.folderFail = false
  await page.getByRole('button', { name: '重新加载', exact: true }).click()
  await expect(page.getByRole('button', { name: '打开文件夹 空文件夹', exact: true })).toBeVisible()
  await page.getByRole('button', { name: '泵与设备返回上级' }).click()
  let release!: () => void
  state.defer = new Promise<void>((resolve) => {
    release = resolve
  })
  await pump.click()
  await expect(page.locator('.library-note:visible')).toHaveText('正在加载图片…')
  await page.locator('.page-tabs').getByRole('button', { name: '设备总览', exact: true }).click()
  const before = (await pens(page)).length
  release()
  await expect(page.locator('.library-note:visible')).toHaveText('拖入画布，或点击添加')
  expect((await pens(page)).length).toBe(before)
  await page.locator('.page-tabs').getByRole('button', { name: '空白画布', exact: true }).click()
  expect(await pens(page)).toHaveLength(0)
})
