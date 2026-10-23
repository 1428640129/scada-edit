import { test, expect } from './fixtures'
import { createWidget } from '../src/core/widgets'

const cases = [
  { kind: 'text', data: { text: '新的显示文字' }, expected: { text: '新的显示文字' } },
  { kind: 'number', data: { value: 42 }, expected: { value: 42 } },
  { kind: 'card', data: { title: '设备概况', content: '运行正常' }, expected: { title: '设备概况', content: '运行正常' } },
  { kind: 'tabs', data: [{ key: 'one', label: '设备', content: '设备详情' }], expected: { tabs: [{ key: 'one', label: '设备', content: '设备详情' }] } },
  { kind: 'table', data: { columns: [{ key: 'device', title: '设备' }], rows: [{ device: '冷机 A' }] }, expected: { columns: [{ key: 'device', title: '设备' }], rows: [{ device: '冷机 A' }] } },
  { kind: 'chart', data: { categories: ['一月'], series: [{ name: '用电量', values: [18] }] }, expected: { chartData: { categories: ['一月'], series: [{ name: '用电量', values: [18] }] } } },
] as const

for (const sample of cases) test('数据页不同组件应用成功并写入设计数据：' + sample.kind, async ({ page }) => {
  const pen = { id: 'target', label: '测试组件', name: sample.kind === 'text' ? 'rectangle' : 'studioWidget', x: 100, y: 100, width: 420, height: 260,
    ...(sample.kind === 'text' ? { text: '旧文字' } : { widget: createWidget(sample.kind, '测试组件') }) }
  await page.addInitScript(pen => {
    localStorage.setItem('xutu-studio.inspector-layout.v2', JSON.stringify({ mode: 'docked' }))
    localStorage.setItem('xutu-studio.project.v1', JSON.stringify({ schema: 'xutu-studio', version: 1, id: 'feedback', name: '反馈检查', activePageId: 'main', pages: [{ id: 'main', name: '测试画布', data: { width: 1920, height: 1080, x: 0, y: 0, scale: 1, origin: { x: 0, y: 0 }, center: { x: 960, y: 540 }, pens: [pen] } }] }))
  }, pen)
  await page.goto('/')
  await expect(page.locator('.studio-shell')).toBeVisible()
  await page.evaluate(() => { const m = (window as any).meta2d; m.active([m.findOne('target')]) })
  await page.locator('.property-tabs .n-tabs-tab').filter({ hasText: '数据' }).click()
  if (sample.kind === 'table' || sample.kind === 'chart') await page.locator('.table-advanced-data > summary').click()
  await page.getByRole('textbox', { name: '组件数据 JSON', exact: true }).fill(JSON.stringify(sample.data))
  await page.locator('.behavior-panel').getByRole('button', { name: '应用数据', exact: true }).click()
  await expect(page.getByText('应用成功', { exact: true })).toBeVisible()
  const result = await page.evaluate(() => { const pen = (window as any).meta2d.findOne('target'); return pen.widget || { text: pen.text } })
  expect(result).toMatchObject(sample.expected)
})

test('表格列和单元格保存后分别提示配置已应用', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('xutu-studio.inspector-layout.v2', JSON.stringify({ mode: 'docked' })))
  await page.goto('/')
  await page.locator('.page-tabs').getByRole('button', { name: '空白画布', exact: true }).click()
  await page.getByRole('textbox', { name: '搜索资源' }).fill('表格')
  await page.getByRole('button', { name: '添加表格', exact: true }).click()
  await page.getByRole('button', { name: '配置表格行列与单元格', exact: true }).click()
  await page.locator('.table-editor-grid thead button').first().click()
  await page.locator('.table-column-dialog input').first().fill('设备名')
  await page.getByRole('button', { name: '保存列配置', exact: true }).click()
  await expect(page.getByText('列配置已应用', { exact: true })).toBeVisible()
  await expect(page.locator('.table-editor-grid thead button').first()).toHaveText('设备名')
  await page.locator('.table-editor-grid tbody td button').first().click()
  await page.getByRole('textbox', { name: '单元格内容', exact: true }).fill('一号设备')
  await page.getByRole('button', { name: '保存单元格配置', exact: true }).click()
  await expect(page.getByText('单元格配置已应用', { exact: true })).toBeVisible()
  await expect(page.locator('.table-editor-grid tbody td button').first()).toHaveText('一号设备')
})
