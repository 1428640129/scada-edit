// Render both model implementations at the same viewport without opening the editor or changing user data.
// node scripts/compare-model-reference.mjs [path-to-reference-project]
import { readFile, mkdir } from 'node:fs/promises'
import { createReadStream } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'
import { createServer, transformWithOxc } from 'vite'
import vue from '@vitejs/plugin-vue'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const reference = resolve(process.argv[2] ?? resolve(root, '../../qp/project-sh-qp-sx-software-park-web'))
const output = resolve(root, '.model-comparison.local')
const sceneSource = await readFile(resolve(reference, 'src/services/three/park-scene.ts'), 'utf8')
const mappingSource = await readFile(resolve(reference, 'src/services/three/park-model-mapping.ts'), 'utf8')
const entry = '/__comparison-entry.js'
const html = `<!doctype html><html><head><link rel="stylesheet" href="/src/scenes.css"><style>
html,body{margin:0;background:#051722}#app{position:relative;width:1100px;height:700px}
.model-viewer{width:100%;height:100%}.three-label-layer{position:absolute;inset:0;display:none}
.three-park-canvas{display:block;width:100%;height:100%}
</style></head><body><div id="app" class="widget-dark"></div><script type="module" src="${entry}"></script></body></html>`
const server = await createServer({
  root, configFile: false, logLevel: 'error',
  plugins: [vue(), {
    name: 'model-reference-comparison',
    configureServer(server) {
      server.middlewares.use('/__comparison.html', (_req, res) => {
        res.setHeader('Content-Type', 'text/html'); res.end(html)
      })
      server.middlewares.use('/assets/models/software-park.glb', (_req, res) => {
        res.setHeader('Content-Type', 'model/gltf-binary')
        createReadStream(resolve(root, 'public/models/software-park/software-park.glb')).pipe(res)
      })
    },
    resolveId(id) {
      if ([entry, '/__reference-scene.ts', '/__reference-mapping.ts'].includes(id)) return '\0' + id
    },
    async load(id) {
      if (id === '\0/__reference-scene.ts')
        return (await transformWithOxc(sceneSource.replace("'./park-model-mapping'", "'/__reference-mapping.ts'"), 'reference-scene.ts')).code
      if (id === '\0/__reference-mapping.ts') return (await transformWithOxc(mappingSource, 'reference-mapping.ts')).code
      if (id !== '\0' + entry) return
      return `
        import { createApp, h } from 'vue'
        import ModelWidget from '/src/components/ModelWidget.vue'
        import { createWidget } from '/src/core/widgets.ts'
        import { createModelSettings } from '/src/core/model-catalog.ts'
        import { createParkScene } from '/__reference-scene.ts'
        const params = new URLSearchParams(location.search)
        if (params.get('variant') === 'reference') {
          window.controller = createParkScene(document.getElementById('app'), {
            onReady: () => document.body.dataset.ready = 'true',
            onLoadError: error => { console.error(error); document.body.dataset.failed = 'true' },
          })
        } else {
          const kind = params.get('kind') || 'park'
          createApp({render:()=>h(ModelWidget, {
            config: {...createWidget('model3d', kind), model: createModelSettings(kind)},
            dark: true, preview: true,
          })}).mount('#app')
        }
      `
    },
  }],
  server: { host: '127.0.0.1', port: 0 },
})
let browser
try {
  await mkdir(output, { recursive: true })
  await server.listen()
  const { port } = server.httpServer.address()
  browser = await chromium.launch({ channel: 'chrome', headless: true })
  const page = await browser.newPage({ viewport: { width: 1100, height: 700 }, deviceScaleFactor: 1.5 })
  page.on('pageerror', error => console.error(error.message))
  for (const variant of ['reference', 'current']) {
    await page.goto(`http://127.0.0.1:${port}/__comparison.html?variant=${variant}`)
    await page.locator(variant === 'reference' ? 'body[data-ready="true"]' : '.model-viewer[data-ready="true"]').waitFor()
    await page.screenshot({ path: resolve(output, `${variant}.png`) })
    console.log(`${variant}: ${resolve(output, `${variant}.png`)}`)
  }
} finally {
  await browser?.close()
  await server.close()
}
