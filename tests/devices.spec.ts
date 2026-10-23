import { test, expect } from './fixtures'
import { deviceSymbols } from '../src/core/devices'
import { blankData } from '../src/core/demo'
import { readFile } from 'node:fs/promises'

test('合并素材入口后，已保存的设备图元仍可编辑、保存和导入', async ({ page }) => {
  const project = {
    schema: 'xutu-studio',
    version: 1,
    id: 'existing-devices',
    name: '已有设备项目',
    activePageId: 'devices',
    pages: [
      {
        id: 'devices',
        name: '已有设备',
        data: {
          ...blankData(),
          pens: deviceSymbols.map((symbol, i) => ({
            ...symbol.pen,
            id: 'device-' + i,
            label: symbol.label,
            x: 30 + (i % 8) * 210,
            y: 30 + Math.floor(i / 8) * 220,
          })),
        },
      },
    ],
  }
  await page.addInitScript(
    (json) => localStorage.setItem('xutu-studio.project.v1', json),
    JSON.stringify(project),
  )
  await page.goto('/')
  await expect(page.locator('.statusbar')).toContainText('31 个图形')
  await expect(page.getByRole('button', { name: '设备面板', exact: true })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '素材面板', exact: true })).toBeVisible()
  const drawings = await page.evaluate(() => {
    const m = (window as any).meta2d
    return m.store.data.pens.map((p: any) => ({
      name: p.name,
      hasPath: m.store.path2dMap.get(p) instanceof Path2D,
    }))
  })
  expect(new Set(drawings.map((p: any) => p.name)).size).toBe(31)
  expect(drawings.every((p: any) => p.hasPath)).toBe(true)
  await page.getByRole('button', { name: '保存', exact: true }).click()
  const downloadPromise = page.waitForEvent('download')
  await page.getByRole('button', { name: '导出', exact: true }).click()
  const backup = await readFile((await (await downloadPromise).path())!, 'utf8')
  await page
    .locator('input[accept=".json,application/json"]')
    .setInputFiles({
      name: 'devices.json',
      mimeType: 'application/json',
      buffer: Buffer.from(backup),
    })
  await page.getByRole('button', { name: '打开项目', exact: true }).click()
  await expect(page.locator('.statusbar')).toContainText('31 个图形')
  await page.getByRole('button', { name: '图层面板', exact: true }).click()
  await page.locator('.layers-list').getByRole('button', { name: '离心泵', exact: true }).click()
  await page.getByRole('textbox', { name: '宽度', exact: true }).fill('240')
  await page.getByRole('textbox', { name: '组件名称', exact: true }).click()
  await expect(page.getByRole('textbox', { name: '宽度', exact: true })).toHaveValue('240')
})
