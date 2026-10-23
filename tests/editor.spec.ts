import { test, expect, type Page } from './fixtures'
import { readFile } from 'node:fs/promises'

const storageKey = 'xutu-studio.project.v1'
async function stored(page: Page) {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? 'null'), storageKey)
}

test('顶部暂时隐藏项目导入导出入口', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('button', { name: '导入', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '导出', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '保存', exact: true })).toBeVisible()
})

test('编辑器不提供组件连线能力', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.meta2d-canvas canvas').first()).toBeVisible()
  await expect(page.getByRole('button', { name: '连线工具', exact: true })).toHaveCount(0)
  expect(
    await page.evaluate(() => {
      const options = (window as any).meta2d.store.options
      return {
        autoAnchor: options.autoAnchor,
        disableAnchor: options.disableAnchor,
        disableEmptyLine: options.disableEmptyLine,
      }
    }),
  ).toEqual({ autoAnchor: false, disableAnchor: true, disableEmptyLine: true })
})

test('示例、模拟预览和设计值恢复', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  await expect(page.locator('.meta2d-canvas canvas').first()).toBeVisible()
  await expect(page.locator('.canvas-error')).toHaveCount(0)
  await page.getByRole('button', { name: '保存', exact: true }).click()
  const before = await stored(page)
  expect(before.pages[0].data.pens.length).toBeGreaterThan(20)
  await page.screenshot({ path: 'test-results/editor-overview.png', fullPage: true })
  await expect(page.getByRole('button', { name: '数据面板', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect(page.getByText('正在预览画布')).toBeVisible()
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          (window as any).meta2d.store.data.pens.find(
            (pen: any) => pen.binding?.pointId === 'water.temperature',
          )?.text,
      ),
    )
    .not.toBe('24.6 °C')
  await page.getByRole('button', { name: '返回编辑' }).click()
  await page.getByRole('button', { name: '保存', exact: true }).click()
  const after = await stored(page)
  expect(after.pages[0].data.pens.map((p: { text: string }) => p.text)).toEqual(
    before.pages[0].data.pens.map((p: { text: string }) => p.text),
  )
  expect(errors).toEqual([])
})

test('多画布编辑、撤销、持久化和导入导出', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  await page.locator('.page-tabs').getByRole('button', { name: '空白画布', exact: true }).click()
  await page.getByRole('button', { name: '添加矩形', exact: true }).click()
  await expect(page.getByRole('textbox', { name: '组件名称', exact: true })).toHaveValue('矩形')
  await page.getByRole('textbox', { name: '显示文本', exact: true }).fill('自定义设备')
  await page.getByRole('textbox', { name: '组件名称', exact: true }).click()
  await page.getByRole('button', { name: '撤销', exact: true }).click()
  await expect(page.getByRole('textbox', { name: '显示文本', exact: true })).toHaveValue('矩形')
  await page.getByRole('button', { name: '重做', exact: true }).click()
  await expect(page.getByRole('textbox', { name: '显示文本', exact: true })).toHaveValue(
    '自定义设备',
  )
  await page.getByRole('button', { name: '复制图形', exact: true }).click()
  await expect(page.locator('.statusbar')).toContainText('2 个图形')
  await page.getByRole('button', { name: '删除图形', exact: true }).click()
  await expect(page.locator('.statusbar')).toContainText('1 个图形')
  await page.locator('.page-tabs').getByRole('button', { name: '设备总览', exact: true }).click()
  await page.locator('.page-tabs').getByRole('button', { name: '空白画布', exact: true }).click()
  await expect(page.locator('.statusbar')).toContainText('1 个图形')
  await page.getByRole('textbox', { name: '画布名称', exact: true }).fill('我的场景')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await page.reload()
  await expect(page.locator('.page-tabs button.active')).toContainText('我的场景')
  await expect(page.locator('.statusbar')).toContainText('1 个图形')
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出', exact: true }).click()
  const download = await downloadPromise
  const backup = await readFile((await download.path())!, 'utf8')
  const data = JSON.parse(backup)
  expect(data.pages[1].data.pens[0].text).toBe('自定义设备')
  await page.getByRole('button', { name: '新增画布', exact: true }).click()
  await expect(page.locator('.page-tabs button.active')).toContainText('画布 3')
  await page.locator('input[accept=".json,application/json"]').setInputFiles({
    name: 'backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(backup),
  })
  await page.getByRole('button', { name: '打开项目', exact: true }).click()
  await expect(page.locator('.page-tabs button.active')).toContainText('我的场景')
  await expect(page.locator('.statusbar')).toContainText('1 个图形')
  expect(errors).toEqual([])
})
