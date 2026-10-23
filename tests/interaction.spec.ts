import { test, expect } from './fixtures'

test('组件拖放、缩放后尺寸编辑、点位绑定和画布删除', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.addInitScript(() => localStorage.setItem('xutu-studio.inspector-layout.v2', JSON.stringify({ mode: 'docked' })))
  await page.goto('/')
  await page.locator('.page-tabs').getByRole('button', { name: '空白画布', exact: true }).click()
  await page.getByRole('button', { name: '放大', exact: true }).click()
  await page
    .getByRole('button', { name: '添加矩形', exact: true })
    .dragTo(page.getByTestId('meta2d-canvas'), { targetPosition: { x: 350, y: 260 } })
  await expect(page.locator('.statusbar')).toContainText('1 个图形')
  await expect(page.getByRole('textbox', { name: '组件名称', exact: true })).toHaveValue('矩形')
  await page.getByRole('textbox', { name: '宽度', exact: true }).fill('240')
  await page.getByRole('textbox', { name: '组件名称', exact: true }).click()
  await expect(page.getByRole('textbox', { name: '宽度', exact: true })).toHaveValue('240')
  await page.locator('.property-tabs .n-tabs-tab').filter({ hasText: '数据' }).click()
  await page.getByTestId('binding-demo-point').click()
  await page.getByText('供水温度', { exact: true }).click()
  await page.getByPlaceholder('例如： °C').fill(' °C')
  await page.getByRole('button', { name: '保存', exact: true }).click()
  const design = await page.evaluate(() => {
    const p = JSON.parse(localStorage.getItem('xutu-studio.project.v1')!)
    return p.pages.find((x: { id: string }) => x.id === p.activePageId).data
  })
  expect(design.pens[0].width / design.scale).toBeCloseTo(240)
  expect(design.pens[0].binding).toMatchObject({
    pointId: 'water.temperature',
    mode: 'value',
    suffix: ' °C',
  })
  await page.getByRole('button', { name: '预览', exact: true }).click()
  const runtimeText = await page.evaluate(
    () =>
      (window as unknown as { meta2d: { data(): { pens: { text: string }[] } } }).meta2d.data()
        .pens[0]!.text,
  )
  expect(runtimeText).toMatch(/\d+\.\d+ °C/)
  await page.getByRole('button', { name: '返回编辑' }).click()
  await page.getByRole('button', { name: '画布面板', exact: true }).click()
  await page.getByRole('button', { name: '删除画布 空白画布', exact: true }).click()
  await page.getByRole('button', { name: '删除', exact: true }).click()
  await expect(page.locator('.page-tabs button.active')).toContainText('设备总览')
  await expect(page.locator('.statusbar')).toContainText('26 个图形')
  expect(errors).toEqual([])
})
