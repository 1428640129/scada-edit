import { test, expect, type Locator } from './fixtures'
import { readFile } from 'node:fs/promises'

async function dragToEdge(source: Locator, target: Locator, after: boolean, axis: 'x' | 'y' = 'x') {
  const box = (await target.boundingBox())!
  await source.dragTo(target, {
    targetPosition:
      axis === 'x'
        ? { x: after ? box.width - 5 : 5, y: box.height / 2 }
        : { x: box.width / 2, y: after ? box.height - 5 : 5 },
  })
}

test('拖拽画布排序同步标签与管理列表，保持选中内容并支持保存导入', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const tabs = page.locator('.page-tabs')
  const triggers = tabs.locator('.page-tab-trigger')
  const rows = page.locator('.page-list .page-open')
  await page.goto('/')
  await tabs.getByRole('button', { name: '新增画布', exact: true }).click()
  await tabs.getByRole('button', { name: '新增画布', exact: true }).click()
  const initial = ['设备总览', '空白画布', '画布 3', '画布 4']
  await expect(triggers).toHaveText(initial)
  await tabs.getByRole('button', { name: '空白画布', exact: true }).click()
  await page.getByRole('button', { name: '组件面板', exact: true }).click()
  await page.getByRole('button', { name: '添加矩形', exact: true }).click()
  await page.getByRole('button', { name: '画布面板', exact: true }).click()
  await dragToEdge(triggers.filter({ hasText: '画布 4' }), triggers.first(), false)
  await expect(triggers).toHaveText(['画布 4', '设备总览', '空白画布', '画布 3'])
  await expect(tabs.locator('button.active')).toHaveText('空白画布')
  await expect(page.locator('.statusbar')).toContainText('1 个图形')
  await dragToEdge(triggers.first(), triggers.last(), true)
  await expect(triggers).toHaveText(initial)
  await dragToEdge(triggers.filter({ hasText: '空白画布' }), triggers.last(), true)
  await expect(triggers).toHaveText(['设备总览', '画布 3', '画布 4', '空白画布'])
  await tabs.getByRole('button', { name: '关闭画布标签 画布 3', exact: true }).click()
  await dragToEdge(rows.filter({ hasText: '画布 3' }), rows.first(), false, 'y')
  await expect(triggers).toHaveText(['设备总览', '画布 4', '空白画布'])
  await expect(page.locator('.page-open span')).toHaveText([
    '画布 3',
    '设备总览',
    '画布 4',
    '空白画布',
  ])
  await rows.filter({ hasText: '画布 3' }).click()
  await expect(triggers).toHaveText(['画布 3', '设备总览', '画布 4', '空白画布'])
  // Moving two equally named canvases still uses their unique IDs.
  await page.getByRole('textbox', { name: '画布名称', exact: true }).fill('空白画布')
  await page.getByRole('textbox', { name: '画布宽度', exact: true }).click()
  const movedId = await tabs.locator('.page-tab').first().getAttribute('data-page-id')
  await dragToEdge(triggers.first(), triggers.last(), true)
  await expect(tabs.locator('.page-tab').last()).toHaveAttribute('data-page-id', movedId!)
  await expect(tabs.locator('button.active')).toHaveText('空白画布')
  const orderedIds = await tabs
    .locator('.page-tab')
    .evaluateAll((elements) => elements.map((e) => e.getAttribute('data-page-id')))
  await page.reload()
  await expect
    .poll(() =>
      tabs
        .locator('.page-tab')
        .evaluateAll((elements) => elements.map((e) => e.getAttribute('data-page-id'))),
    )
    .toEqual(orderedIds)
  await expect(tabs.locator('.page-tab.active')).toHaveAttribute('data-page-id', movedId!)
  await page.getByRole('button', { name: '画布面板', exact: true }).click()
  await page.getByRole('button', { name: '预览', exact: true }).click()
  for (const item of [...(await triggers.all()), ...(await rows.all())])
    await expect(item).toHaveAttribute('draggable', 'false')
  await page.getByRole('button', { name: '返回编辑', exact: true }).click()
  await page.getByRole('button', { name: '多选', exact: true }).click()
  for (const item of [...(await triggers.all()), ...(await rows.all())])
    await expect(item).toHaveAttribute('draggable', 'false')
  await page.getByRole('button', { name: '完成', exact: true }).click()
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出', exact: true }).click()
  const backup = await readFile((await (await downloadPromise).path())!, 'utf8')
  expect(JSON.parse(backup).pages.map((p: any) => p.id)).toEqual(orderedIds)
  await tabs.getByRole('button', { name: '新增画布', exact: true }).click()
  await page.locator('input[accept=".json,application/json"]').setInputFiles({
    name: 'ordered.json',
    mimeType: 'application/json',
    buffer: Buffer.from(backup),
  })
  await page.getByRole('button', { name: '打开项目', exact: true }).click()
  await expect
    .poll(() =>
      tabs
        .locator('.page-tab')
        .evaluateAll((elements) => elements.map((e) => e.getAttribute('data-page-id'))),
    )
    .toEqual(orderedIds)
  expect(errors).toEqual([])
})

test('标签较多时拖至边缘自动滚动，移出排序区域取消不会修改顺序', async ({ page }) => {
  test.setTimeout(60_000)
  const tabs = page.locator('.page-tabs')
  const triggers = tabs.locator('.page-tab-trigger')
  await page.goto('/')
  for (let i = 0; i < 10; i++)
    await tabs.getByRole('button', { name: '新增画布', exact: true }).click()
  await tabs.evaluate((e) => (e.scrollLeft = 0))
  const initial = await triggers.allTextContents()
  const first = (await triggers.first().boundingBox())!
  const strip = (await tabs.boundingBox())!
  await page.mouse.move(first.x + 30, first.y + first.height / 2)
  await page.mouse.down()
  await page.mouse.move(first.x + 45, first.y + first.height / 2, { steps: 4 })
  await page.mouse.move(strip.x + strip.width - 4, strip.y + strip.height / 2, { steps: 10 })
  await expect
    .poll(() => tabs.evaluate((e) => e.scrollLeft + e.clientWidth >= e.scrollWidth - 1))
    .toBe(true)
  // 自动滚动会改变鼠标下方的元素，再移动一次让浏览器派发 dragover。
  await page.mouse.move(strip.x + strip.width - 6, strip.y + strip.height / 2)
  await expect(tabs.locator('.drop-after')).toHaveCount(1)
  await page.mouse.up()
  await expect(triggers).toHaveText([...initial.slice(1), initial[0]!])
  await expect(tabs.locator('.is-dragging,.drop-after,.drop-before')).toHaveCount(0)
  const ordered = await triggers.allTextContents()
  await triggers
    .last()
    .dragTo(page.getByTestId('meta2d-canvas'), { targetPosition: { x: 350, y: 300 } })
  await expect(triggers).toHaveText(ordered)
  await expect(tabs.locator('.is-dragging,.drop-after,.drop-before')).toHaveCount(0)
})
