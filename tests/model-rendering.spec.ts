import { expect, test } from '@playwright/test'

test('专业 3D 模型具有有效像素、材质层次和完整构图', async ({ page }) => {
  test.setTimeout(90_000)
  await page.addInitScript(() => {
    sessionStorage.setItem(
      'scada-studio.auth.v1',
      JSON.stringify({ token: 'model-rendering-test-token' }),
    )
  })
  await page.route('**/*', async (route) => {
    const path = new URL(route.request().url()).pathname
    if (path.endsWith('/system/user/getInfo'))
      return route.fulfill({
        json: { code: 200, data: { user: { userName: 'model-tester', nickName: '模型测试' } } },
      })
    if (path.endsWith('/scada/getCurrentTenantProject'))
      return route.fulfill({ json: { code: 200, data: null } })
    if (path.endsWith('/scada/list'))
      return route.fulfill({ json: { code: 200, data: { rows: [], total: 0 } } })
    if (path.endsWith('/scada/getProjectAllTenant'))
      return route.fulfill({ json: { code: 200, data: { tenantEnabled: false, voList: [] } } })
    if (path.endsWith('/auth/code'))
      return route.fulfill({ json: { code: 200, data: { captchaEnabled: false } } })
    if (path.endsWith('/auth/refresh') || path.endsWith('/auth/logout'))
      return route.fulfill({ json: { code: 200 } })
    return route.fallback()
  })

  await page.goto('/')
  await expect(page.locator('.studio-shell')).toBeVisible()
  await page.locator('.page-tabs').getByRole('button', { name: '空白画布', exact: true }).click()
  await page.getByRole('button', { name: '3D模型面板', exact: true }).click()

  const viewer = page.locator('.model-viewer')
  const canvas = page.getByTestId('model-renderer').locator('canvas')
  for (const [label, kind] of [
    ['智慧软件园', 'park'],
    ['楼宇建筑', 'building'],
    ['城市建筑群', 'city'],
    ['商务高楼', 'tower'],
    ['BIM 楼层', 'bim'],
    ['数字孪生楼宇', 'twin'],
    ['工业厂房', 'factory'],
    ['校园建筑群', 'campus'],
    ['冷水机组', 'hvac'],
  ]) {
    await page.getByRole('button', { name: '添加3D模型 ' + label, exact: true }).click()
    await expect(viewer).toHaveAttribute('data-model-kind', kind)
    await expect(viewer).toHaveAttribute('data-ready', 'true')
    await expect(viewer).toHaveAttribute('data-model-source', kind === 'hvac' ? 'procedural' : 'asset')
    await expect(page.locator('.model-error')).toHaveCount(0)

    const screenshot = await canvas.screenshot()
    const pixels = await page.evaluate(async (source) => {
      const image = new Image()
      image.src = source
      await image.decode()
      const sample = document.createElement('canvas')
      sample.width = image.width
      sample.height = image.height
      const context = sample.getContext('2d')!
      context.drawImage(image, 0, 0)
      const data = context.getImageData(0, 0, sample.width, sample.height).data
      let varied = 0
      let darkest = 255
      let brightest = 0
      const background = [data[0]!, data[1]!, data[2]!]
      for (let index = 0; index < data.length; index += 4) {
        const difference =
          Math.abs(data[index]! - background[0]) +
          Math.abs(data[index + 1]! - background[1]) +
          Math.abs(data[index + 2]! - background[2])
        if (difference > 28) varied++
        const luminance = data[index]! * 0.2126 + data[index + 1]! * 0.7152 + data[index + 2]! * 0.0722
        darkest = Math.min(darkest, luminance)
        brightest = Math.max(brightest, luminance)
      }
      return { varied, contrast: brightest - darkest, total: sample.width * sample.height }
    }, 'data:image/png;base64,' + screenshot.toString('base64'))
    expect(pixels.varied / pixels.total).toBeGreaterThan(0.08)
    expect(pixels.contrast).toBeGreaterThan(55)
    await canvas.screenshot({ path: `test-results/professional-model-${kind}.png` })

    await page.getByRole('button', { name: '删除图形', exact: true }).click()
    await expect(viewer).toHaveCount(0)
  }
})
