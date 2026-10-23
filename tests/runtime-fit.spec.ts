import { test, expect, type Page } from './fixtures'
import { blankData } from '../src/core/demo'
import { createWidget } from '../src/core/widgets'
import { createEventRule } from '../src/core/behaviors'
import type { StudioPen } from '../src/core/types'
import { readFile } from 'node:fs/promises'
import { normalizeSettings, type PageSettings } from '../src/core/page-settings'

const projectId = '2026128374223949826', pageId = '2026128374223949881'
async function backend(page: Page, mode: PageSettings['previewFit'], publishedFit: PageSettings['publishedFit'] | 'stretch' = 'follow', extra: StudioPen[] = []) {
  const row = {
    projectId, projectPageId: pageId, projectPageName: '四角边界', type: '2',
    parentId: '-1', orderNum: 1, deployStatus: '1',
    componentInfo: JSON.stringify({
      schema: 'xutu-studio', version: 1, id: 'fit-test', projectId,
      name: '发布适屏测试', activePageId: 'main', pages: [{
        id: 'main', name: '四角边界', projectPageId: pageId,
        settings: { ...normalizeSettings({ previewFit: mode, publishedFit }), publishedFit },
        data: { ...blankData(), grid: true, width: 1920, height: 1080, pens: [
          { id: 'top-left', name: 'rectangle', x: 0, y: 0, width: 50, height: 50, background: '#1c8c50' },
          { id: 'bottom-right', name: 'rectangle', x: 1870, y: 1030, width: 50, height: 50, background: '#4266e8' },
          ...extra,
        ] },
      }],
    }),
  }
  await page.route('**/api/**', route => {
    const path = new URL(route.request().url()).pathname.replace('/api', '')
    const ok = (data: unknown) => route.fulfill({ json: { code: 200, data } })
    if (path === '/scada/' + projectId) return ok({ projectId, projectName: '发布适屏测试', projectPageId: pageId })
    if (path === '/projectPage/getProjectPageTree') return ok([row])
    if (path === '/projectPage/' + pageId) return ok(row)
    if (path === '/projectPage' && route.request().method() === 'PUT') {
      Object.assign(row, route.request().postDataJSON())
      return ok(true)
    }
    if (path === '/projectPage/updateProjectPageStatus' && route.request().method() === 'PUT') {
      row.deployStatus = route.request().postDataJSON().deployStatus
      return ok(true)
    }
    return route.fallback()
  })
  return row
}
async function view(page: Pick<Page, 'evaluate'>) {
  return page.evaluate(() => {
    const m = (window as any).meta2d, d = m.store.data
    return {
      width: m.canvas.externalElements.clientWidth, height: m.canvas.externalElements.clientHeight,
      left: d.origin.x + d.x, top: d.origin.y + d.y,
      pageWidth: d.width * d.scale, pageHeight: d.height * d.scale,
      corners: d.pens.map((p: any) => ({
        x: p.calculative.worldRect.x + d.x, y: p.calculative.worldRect.y + d.y,
        width: p.calculative.worldRect.width, height: p.calculative.worldRect.height,
      })),
    }
  })
}

for (const mode of ['contain', 'width', 'height'] as const) {
  test('发布页 ' + mode + ' 不添加边距，窗口改变后继续贴合对应边界', async ({ page }) => {
    await backend(page, mode)
    await page.goto('/preview?projectId=' + projectId + '&projectPageId=' + pageId)
    await expect(page.getByTestId('published-runtime')).toBeVisible()
    expect(await page.evaluate(() => (window as any).meta2d.store.data.grid)).toBe(false)
    for (const size of [{ width: 1440, height: 866 }, { width: 1900, height: 850 }, { width: 900, height: 1000 }]) {
      await page.setViewportSize(size)
      await expect.poll(async () => {
        const v = await view(page)
        return mode === 'width' ? Math.abs(v.width - v.pageWidth)
          : mode === 'height' ? Math.abs(v.height - v.pageHeight)
          : Math.min(Math.abs(v.width - v.pageWidth), Math.abs(v.height - v.pageHeight))
      }).toBeLessThan(1)
      const canvasBox = await page.getByTestId('runtime-canvas').boundingBox()
      expect(canvasBox).toMatchObject({ x: 0, y: 0, width: size.width, height: size.height })
      const v = await view(page)
      expect(Math.abs(v.left - (v.width - v.pageWidth) / 2)).toBeLessThan(1)
      expect(Math.abs(v.top - (v.height - v.pageHeight) / 2)).toBeLessThan(1)
      expect(v.pageWidth / v.pageHeight).toBeCloseTo(1920 / 1080, 5)
      if (mode === 'contain') {
        // Edge components must remain fully visible, including on a tall viewport.
        for (const corner of v.corners) {
          expect(corner.x).toBeGreaterThanOrEqual(-1)
          expect(corner.y).toBeGreaterThanOrEqual(-1)
          expect(corner.x + corner.width).toBeLessThanOrEqual(v.width + 1)
          expect(corner.y + corner.height).toBeLessThanOrEqual(v.height + 1)
        }
      }
    }
  })
}


test('编辑器点击预览直接全屏，无操作边距，退出后恢复设计视口', async ({ page }) => {
  await backend(page, 'width')
  await page.goto('/?projectId=' + projectId + '&projectPageId=' + pageId)
  await expect(page.locator('.canvas-caption')).toContainText('四角边界')
  const before = await view(page)
  expect(await page.evaluate(() => (window as any).meta2d.store.data.grid)).toBe(true)
  await page.getByRole('button', { name: '预览', exact: true }).click()
  await expect.poll(async () => {
    const v = await view(page)
    return Math.abs(v.width - v.pageWidth)
  }).toBeLessThan(1)
  await page.getByRole('button', { name: '返回编辑', exact: true }).click()
  await expect.poll(() => view(page)).toEqual(before)
  expect(await page.evaluate(() => (window as any).meta2d.store.data.grid)).toBe(true)
})


test('旧版拉伸配置自动等比例适屏，宽屏、4K及竖屏不变形、不漂移或修改原设计', async ({ page }) => {
  expect(normalizeSettings({}).publishedFit).toBe('contain')
  expect(normalizeSettings({ publishedFit: 'stretch' }).publishedFit).toBe('contain')
  const original = await backend(page, 'contain', 'stretch', [
    { id: 'parent', name: 'rectangle', x: 300, y: 100, width: 400, height: 300, children: ['child'] },
    { id: 'child', name: 'rectangle', parentId: 'parent', x: .25, y: .25, width: .5, height: .5 },
    { id: 'wire', name: 'line', type: 1, x: 50, y: 50, width: 1820, height: 980,
      anchors: [{ id: 'from', penId: 'wire', x: 0, y: 0 }, { id: 'to', penId: 'wire', x: 1, y: 1 }] },
  ])
  const saved = original.componentInfo
  await page.goto('/preview?projectId=' + projectId + '&projectPageId=' + pageId)
  await expect(page.getByTestId('published-runtime')).toBeVisible()
  for (const size of [
    { width: 1366, height: 768 }, { width: 1920, height: 1080 }, { width: 2560, height: 1080 },
    { width: 3840, height: 2160 }, { width: 1080, height: 1920 }, { width: 1366, height: 768 },
  ]) {
    await page.setViewportSize(size)
    await expect.poll(async () => {
      const v = await view(page)
      const scale = Math.min(size.width / 1920, size.height / 1080)
      return Math.max(Math.abs(v.pageWidth - 1920 * scale), Math.abs(v.pageHeight - 1080 * scale),
        Math.abs(v.width - size.width), Math.abs(v.height - size.height),
        Math.abs(v.left - (size.width - v.pageWidth) / 2), Math.abs(v.top - (size.height - v.pageHeight) / 2))
    }).toBeLessThan(1)
    const v = await view(page)
    expect(Math.abs(v.left - (size.width - v.pageWidth) / 2)).toBeLessThan(1)
    expect(Math.abs(v.top - (size.height - v.pageHeight) / 2)).toBeLessThan(1)
    expect(v.pageWidth / v.pageHeight).toBeCloseTo(1920 / 1080, 5)
    for (const corner of v.corners.slice(0, 2)) {
      expect(corner.x).toBeGreaterThanOrEqual(-1); expect(corner.y).toBeGreaterThanOrEqual(-1)
      expect(corner.x + corner.width).toBeLessThanOrEqual(size.width + 1)
      expect(corner.y + corner.height).toBeLessThanOrEqual(size.height + 1)
    }
    expect((v.corners[2].x - v.left) / v.pageWidth).toBeCloseTo(300 / 1920, 5)
    expect((v.corners[3].x - v.left) / v.pageWidth).toBeCloseTo(400 / 1920, 5)
    expect((v.corners[3].y - v.top) / v.pageHeight).toBeCloseTo(175 / 1080, 5)
    const ends = await page.evaluate(() => {
      const m = (window as any).meta2d, d = m.store.data
      return m.store.pens.wire.calculative.worldAnchors.map((a: any) => ({ x: a.x + d.x, y: a.y + d.y }))
    })
    expect((ends[0].x - v.left) / v.pageWidth).toBeCloseTo(50 / 1920, 5)
    expect((ends[1].y - v.top) / v.pageHeight).toBeCloseTo(1030 / 1080, 5)
  }
  expect(original.componentInfo).toBe(saved)
  await page.goto('/?projectId=' + projectId + '&projectPageId=' + pageId)
  await expect(page.locator('.canvas-caption')).toContainText('1920 × 1080')
  const originalRect = await page.evaluate(() => {
    const m = (window as any).meta2d
    return m.getPenRect(m.store.pens.parent)
  })
  for (const [key, expected] of Object.entries({ x: 300, y: 100, width: 400, height: 300 }))
    expect(originalRect[key as keyof typeof originalRect]).toBeCloseTo(expected, 6)
})

test('等比例适屏时菜单、图表和3D保持设计比例，视频元素与已输入内容保留', async ({ page }) => {
  test.setTimeout(60_000)
  const video = createWidget('video', '监控视频')
  video.video = { ...video.video!, sourceKind: 'direct', source: '/monitor/responsive.mp4', protocol: 'native', autoplay: false }
  await page.route('**/monitor/responsive.mp4', async route => route.fulfill({
    contentType: 'video/mp4', body: await readFile(new URL('./fixtures/video/sample.mp4', import.meta.url)),
  }))
  await backend(page, 'contain', 'stretch', [
    { id: 'menu', name: 'studioWidget', x: 0, y: 0, width: 260, height: 1080,
      widget: { ...createWidget('menu', '菜单'), menu: { layout: 'vertical', mode: 'auto', showTitle: false, items: [] } } },
    { id: 'chart', name: 'studioWidget', x: 300, y: 80, width: 600, height: 400, widget: createWidget('chart', '趋势图') },
    { id: 'model', name: 'studioWidget', x: 950, y: 80, width: 600, height: 500, widget: createWidget('model3d', '模型') },
    { id: 'video', name: 'studioWidget', x: 300, y: 540, width: 600, height: 360, widget: video },
    { id: 'input', name: 'studioWidget', x: 1000, y: 700, width: 500, height: 80, widget: createWidget('input', '运行值') },
  ])
  await page.goto('/preview?projectId=' + projectId + '&projectPageId=' + pageId)
  await expect(page.locator('.model-viewer[data-ready="true"]')).toBeVisible()
  await expect(page.getByTestId('chart-renderer').locator('svg')).toBeVisible()
  const input = page.locator('[data-widget-id="input"] input')
  await input.fill('窗口变化保留输入')
  await page.evaluate(() => {
    const w = window as any
    w.responsiveVideo = document.querySelector('video')
    w.responsiveModel = document.querySelector('.model-renderer canvas')
  })
  for (const size of [{ width: 1366, height: 768 }, { width: 2560, height: 1080 }, { width: 1080, height: 1920 }]) {
    await page.setViewportSize(size)
    const menu = page.locator('.studio-widget-host[data-pen-id="menu"]')
    const scale = Math.min(size.width / 1920, size.height / 1080)
    await expect.poll(async () => Math.abs((await menu.boundingBox())!.height - 1080 * scale)).toBeLessThan(2)
    expect((await menu.boundingBox())!.y).toBeCloseTo((size.height - 1080 * scale) / 2, 0)
    for (const [id, ratio] of [['chart', 600 / 400], ['model', 600 / 500], ['video', 600 / 360]] as const) {
      const box = await page.locator(`.studio-widget-host[data-pen-id="${id}"]`).boundingBox()
      expect(Math.abs(box!.width - box!.height * ratio)).toBeLessThan(.05)
    }
    await expect(input).toHaveValue('窗口变化保留输入')
    expect(await page.evaluate(() => {
      const w = window as any
      return w.responsiveVideo === document.querySelector('video') && w.responsiveModel === document.querySelector('.model-renderer canvas')
    })).toBe(true)
    for (const id of ['chart-renderer', 'model-renderer']) {
      await expect.poll(async () => page.getByTestId(id).evaluate((host) => {
        const c = host.querySelector('canvas, svg')! as HTMLElement
        const width = parseFloat(c.style.width || c.getAttribute('width') || '0')
        const height = parseFloat(c.style.height || c.getAttribute('height') || '0')
        return Math.abs(width - host.clientWidth) + Math.abs(height - host.clientHeight)
      })).toBeLessThan(3)
    }
  }
  await page.screenshot({ path: test.info().outputPath('portrait-responsive.png') })
})

test.describe('触屏与鼠标点击', () => {
  test.use({ hasTouch: true })
  test('不同分辨率下原生图形和DOM控件事件位置准确', async ({ page }) => {
    const rule = { ...createEventRule('click-test'), action: 'setProperty' as const, targetId: 'target', property: 'text' as const, value: '已命中' }
    await backend(page, 'contain', 'stretch', [
      { id: 'native', name: 'rectangle', x: 1100, y: 700, width: 400, height: 200, text: '原生点击', studioEvents: [rule] },
      { id: 'button', name: 'studioWidget', x: 600, y: 700, width: 350, height: 120, widget: createWidget('button', 'DOM点击'), studioEvents: [rule] },
      { id: 'target', name: 'rectangle', x: 400, y: 100, width: 200, height: 100, text: '等待' },
    ])
    await page.goto('/preview?projectId=' + projectId + '&projectPageId=' + pageId)
    await expect(page.getByTestId('published-runtime')).toBeVisible()
    for (const size of [{ width: 2560, height: 1080 }, { width: 1080, height: 1920 }]) {
      await page.setViewportSize(size)
      await expect.poll(async () => Math.abs((await view(page)).pageWidth - 1920 * Math.min(size.width / 1920, size.height / 1080))).toBeLessThan(1)
      const point = await page.evaluate(() => {
        const m = (window as any).meta2d, r = m.store.pens.native.calculative.worldRect, d = m.store.data
        return { x: r.x + d.x + r.width / 2, y: r.y + d.y + r.height / 2 }
      })
      for (const touch of [false, true]) {
        await page.evaluate(() => (window as any).meta2d.setValue({ id: 'target', text: '等待' }))
        if (touch) await page.touchscreen.tap(point.x, point.y)
        else await page.mouse.click(point.x, point.y)
        await expect.poll(() => page.evaluate(() => (window as any).meta2d.store.pens.target.text)).toBe('已命中')
      }
      await page.evaluate(() => (window as any).meta2d.setValue({ id: 'target', text: '等待' }))
      await page.locator('[data-widget-id="button"] button').click()
      await expect.poll(() => page.evaluate(() => (window as any).meta2d.store.pens.target.text)).toBe('已命中')
    }
  })
})


test('发布适配可在画布设置切换并随保存发布，设计尺寸保持不变', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('xutu-studio.inspector-layout.v2', JSON.stringify({ mode: 'docked' })))
  const row = await backend(page, 'contain', 'follow')
  await page.goto('/?projectId=' + projectId + '&projectPageId=' + pageId)
  await expect(page.getByRole('radio', { name: '使用下方缩放方式', exact: true })).toBeChecked()
  await page.locator('.fit-radios .n-radio').filter({ hasText: '等比例适屏' }).click()
  await page.getByRole('button', { name: '保存', exact: true }).click()
  await expect(page.getByText('页面已保存并发布', { exact: true })).toBeVisible()
  expect(JSON.parse(row.componentInfo).pages[0].settings).toMatchObject({ width: 1920, height: 1080, publishedFit: 'contain' })
  await page.getByRole('button', { name: '查看页面', exact: true }).click()
  await expect(page.frameLocator('iframe[title="发布系统"]').getByTestId('published-runtime')).toBeVisible()
  const frame = page.frames().find(f => f.url().includes('/preview?'))!
  const v = await view(frame)
  expect(Math.min(Math.abs(v.pageWidth - v.width), Math.abs(v.pageHeight - v.height))).toBeLessThan(1)
  expect(v.pageWidth / v.pageHeight).toBeCloseTo(1920 / 1080, 5)
  await page.goto('/?projectId=' + projectId + '&projectPageId=' + pageId)
  await expect(page.getByRole('radio', { name: '等比例适屏', exact: true })).toBeChecked()
})


test('保留比例图片横向与纵向拼接在多次窗口变化后仍连续', async ({ page }) => {
  const image = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 300; canvas.height = 180
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#4488aa'; ctx.fillRect(0, 0, 300, 180)
    ctx.fillStyle = 'white'; ctx.fillRect(0, 78, 300, 24); ctx.fillRect(138, 0, 24, 180)
    return canvas.toDataURL('image/png')
  })
  await backend(page, 'contain', 'stretch', [
    ...[[400, 250], [700, 250], [400, 430], [700, 430]].map(([x, y], i) => ({
      id: 'segment-' + i, name: 'rectangle', x, y, width: 300, height: 180,
      image, imageRatio: true, lineWidth: 0,
    })),
  ])
  await page.goto('/preview?projectId=' + projectId + '&projectPageId=' + pageId)
  await expect(page.getByTestId('published-runtime')).toBeVisible()
  for (const size of [
    { width: 1366, height: 768 }, { width: 2560, height: 1080 },
    { width: 1080, height: 1920 }, { width: 3840, height: 2160 },
    { width: 1366, height: 768 },
  ]) {
    await page.setViewportSize(size)
    await expect.poll(async () => {
      const v = await view(page)
      return Math.abs(v.pageWidth - 1920 * Math.min(size.width / 1920, size.height / 1080))
    }).toBeLessThan(1)
    const v = await view(page)
    const [a, b, c, d] = v.corners.slice(2)
    for (const rect of [a, b, c, d]) expect(rect.width / rect.height).toBeCloseTo(300 / 180, 5)
    expect(Math.abs(a.x + a.width - b.x)).toBeLessThan(.01)
    expect(Math.abs(c.x + c.width - d.x)).toBeLessThan(.01)
    expect(Math.abs(a.y + a.height - c.y)).toBeLessThan(.01)
    expect(Math.abs(b.y + b.height - d.y)).toBeLessThan(.01)
    expect(Math.abs(a.y - b.y)).toBeLessThan(.01)
    expect(Math.abs(a.x - c.x)).toBeLessThan(.01)
  }
  await page.screenshot({ path: test.info().outputPath('stitched-images.png') })
})
