// Re-render the actual model component without the editor's opaque CSS background.
// Run from the editor project: node scripts/generate-model-thumbnails.mjs
import { mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { createServer } from 'vite'
import vue from '@vitejs/plugin-vue'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const output = resolve(root, 'public/model-thumbnails/transparent')
const entry = '/__model-thumbnail.js'
const moduleId = '\0model-thumbnail-entry'
const html = `<!doctype html><html><head><style>
html, body, #app, .model-viewer, .model-renderer { width: 320px; height: 224px; margin: 0; background: transparent; }
canvas { display: block; width: 100%; height: 100%; }
.plant-model-tools, .model-reset, .environment-scene-caption, .environment-scene-guide, .environment-elevator-panel, .environment-electrical-panel { display: none; }
</style></head><body><div id="app"></div><script type="module" src="${entry}"></script></body></html>`
const server = await createServer({
  root,
  configFile: false,
  logLevel: 'error',
  plugins: [vue(), {
    name: 'model-thumbnail-page',
    configureServer(server) {
      server.middlewares.use('/__model-thumbnail.html', (_req, res) => {
        res.setHeader('Content-Type', 'text/html')
        res.end(html)
      })
    },
    resolveId(id) { if (id === entry) return moduleId },
    load(id) {
      if (id !== moduleId) return
      return `
        import { createApp, h } from 'vue'
        import ModelWidget from '/src/components/ModelWidget.vue'
        import { createWidget } from '/src/core/widgets.ts'
        import { modelCatalog, createModelSettings } from '/src/core/model-catalog.ts'
        const kind = new URLSearchParams(location.search).get('kind')
        const model = modelCatalog.find(item => item.kind === kind)
        if (!model) throw new Error('Unknown model: ' + kind)
        createApp({ render: () => h(ModelWidget, {
          config: { ...createWidget('model3d', model.name), color: model.color,
            model: { ...createModelSettings(model.kind), showGrid: false } },
          dark: true, preview: false,
        }) }).mount('#app')
      `
    },
  }],
  server: { host: '127.0.0.1', port: 0 },
})
let browser
try {
  await server.listen()
  const address = server.httpServer.address()
  if (!address || typeof address === 'string') throw new Error('Thumbnail server did not start')
  const url = `http://127.0.0.1:${address.port}`
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage({ viewport: { width: 320, height: 224 }, deviceScaleFactor: 2 })
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('console', message => {
    if (message.type() === 'warning' && message.text().includes('模型资源加载失败'))
      errors.push(message.text())
  })
  const allKinds = await (await server.ssrLoadModule('/src/core/model-catalog.ts')).modelKinds
  const requested = process.argv.slice(2)
  const kinds = requested.length ? allKinds.filter(kind => requested.includes(kind)) : allKinds
  if (!kinds.length) throw new Error('No matching model kinds: ' + requested.join(', '))
  await mkdir(output, { recursive: true })
  for (const kind of kinds) {
    await page.goto(`${url}/__model-thumbnail.html?kind=${kind}`)
    await page.locator('.model-viewer[data-ready="true"]').waitFor()
    if (await page.locator('.model-error').count()) throw new Error(await page.locator('.model-error').innerText())
    if (errors.length) throw new Error(errors.join('\n'))
    const canvas = page.locator('.model-renderer canvas')
    const png = await canvas.screenshot({ omitBackground: true })
    // Confirm the exported pixels keep their alpha channel and contain a visible model.
    const pixels = await page.evaluate(async (source) => {
      const image = new Image()
      image.src = source
      await image.decode()
      const sample = document.createElement('canvas')
      sample.width = image.width
      sample.height = image.height
      const ctx = sample.getContext('2d')
      ctx.drawImage(image, 0, 0)
      const data = ctx.getImageData(0, 0, sample.width, sample.height).data
      let transparent = 0, visible = 0
      for (let index = 3; index < data.length; index += 4) {
        if (data[index] === 0) transparent++
        if (data[index] > 128) visible++
      }
      return { cornerAlpha: data[3], transparent, visible, total: data.length / 4 }
    }, 'data:image/png;base64,' + png.toString('base64'))
    // Smart park is an immersive landscape with a sky and continuous ground, so its thumbnail is opaque.
    if (kind === 'smart-park' || kind.startsWith('environment-') ? pixels.visible / pixels.total < .95 : pixels.cornerAlpha !== 0 || pixels.transparent / pixels.total < 0.3 || pixels.visible / pixels.total < 0.03)
      throw new Error(`${kind}: invalid thumbnail pixels ${JSON.stringify(pixels)}`)
    const { writeFile } = await import('node:fs/promises')
    await writeFile(resolve(output, `${kind}.png`), png)
    console.log(`${kind}: ${kind === 'smart-park' || kind.startsWith('environment-') ? 'immersive environment' : 'transparent background'} verified`)
  }
} finally {
  await browser?.close()
  await server.close()
}
