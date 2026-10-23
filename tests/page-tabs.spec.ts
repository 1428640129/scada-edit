import { test, expect } from './fixtures'
import { readFile } from 'node:fs/promises'

test('关闭画布标签保留内容、相邻切换并支持刷新和重新打开', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const tabs = page.locator('.page-tabs')
  await page.goto('/')
  await tabs.getByRole('button', { name: '空白画布', exact: true }).click()
  await page.getByRole('button', { name: '添加矩形', exact: true }).click()
  await tabs.getByRole('button', { name: '新增画布', exact: true }).click()
  await page.getByRole('button', { name: '保存', exact: true }).click()
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出', exact: true }).click()
  const download = await downloadPromise
  const backup = await readFile((await download.path())!, 'utf8')
  await tabs.getByRole('button', { name: '关闭画布标签 设备总览', exact: true }).click()
  await expect(tabs.locator('.page-tab')).toHaveCount(2)
  await expect(tabs.locator('button.active')).toContainText('画布 3')
  await expect(page.locator('.page-row')).toHaveCount(3)
  await tabs.getByRole('button', { name: '关闭画布标签 画布 3', exact: true }).click()
  await expect(tabs.locator('button.active')).toContainText('空白画布')
  await expect(page.locator('.statusbar')).toContainText('1 个图形')
  await expect(
    tabs.getByRole('button', { name: '关闭画布标签 空白画布', exact: true }),
  ).toBeDisabled()
  await page.reload()
  await expect(tabs.locator('.page-tab')).toHaveCount(1)
  await expect(tabs.locator('button.active')).toContainText('空白画布')
  await expect(page.locator('.statusbar')).toContainText('1 个图形')
  await page.getByRole('button', { name: '画布面板', exact: true }).click()
  await expect(page.locator('.page-row')).toHaveCount(3)
  await page.locator('.page-row .page-open').filter({ hasText: '设备总览' }).click()
  await expect(tabs.locator('.page-tab')).toHaveCount(2)
  await expect(tabs.locator('button.active')).toContainText('设备总览')
  await expect(page.locator('.statusbar')).toContainText('26 个图形')
  await page.getByRole('button', { name: '预览', exact: true }).click()
  for (const close of await tabs.locator('.close-tab').all()) await expect(close).toBeDisabled()
  await page.getByRole('button', { name: '返回编辑', exact: true }).click()
  await page.getByRole('button', { name: '删除画布 画布 3', exact: true }).click()
  await page.locator('.n-dialog').getByRole('button', { name: '删除', exact: true }).click()
  await expect(page.locator('.page-row')).toHaveCount(2)
  await expect(tabs.locator('.page-tab')).toHaveCount(2)
  await tabs.getByRole('button', { name: '空白画布', exact: true }).click()
  await expect(page.locator('.statusbar')).toContainText('1 个图形')
  await page.locator('input[accept=".json,application/json"]').setInputFiles({
    name: 'tabs.json',
    mimeType: 'application/json',
    buffer: Buffer.from(backup),
  })
  await page.getByRole('button', { name: '打开项目', exact: true }).click()
  await expect(tabs.locator('.page-tab')).toHaveCount(3)
  await expect(page.locator('.page-row')).toHaveCount(3)
  await expect(tabs.locator('button.active')).toContainText('画布 3')
  expect(errors).toEqual([])
})
