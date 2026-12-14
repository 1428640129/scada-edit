import {mkdir,writeFile} from 'node:fs/promises'
import {resolve,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createServer} from 'vite'
import vue from '@vitejs/plugin-vue'
import {chromium} from '@playwright/test'
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),output=resolve(root,'output/electrical-room-v1')
await mkdir(resolve(output,'frames'),{recursive:true})
const entry='/__electrical-entry.js',moduleId='\0electrical-entry'
const server=await createServer({root,configFile:false,logLevel:'error',plugins:[vue(),{
  name:'electrical-room-preview',configureServer(server){server.middlewares.use('/__electrical.html',(_req,res)=>{res.setHeader('Content-Type','text/html');res.end(`<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><style>html,body,#app,.model-viewer,.model-renderer{width:100%;height:100%;margin:0;overflow:hidden}canvas{display:block;width:100%;height:100%}</style><div id="app"></div><script type="module" src="${entry}"></script>`)})},
  resolveId(id){if(id===entry)return moduleId},load(id){if(id!==moduleId)return;return `
    import {createApp,h} from 'vue';import ModelWidget from '/src/components/ModelWidget.vue';import '/src/scenes.css';
    import {createWidget} from '/src/core/widgets.ts';import {createModelSettings} from '/src/core/model-catalog.ts';
    createApp({render:()=>h(ModelWidget,{config:{...createWidget('model3d','变配电室 · 设备通断电与线路流光'),model:createModelSettings('environment-electrical')},dark:true,preview:true})}).mount('#app');
  `},
}],server:{host:'127.0.0.1',port:0}})
let browser
try{
  await server.listen();const origin='http://127.0.0.1:'+server.httpServer.address().port
  browser=await chromium.launch({channel:'chrome',headless:true});const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1})
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.goto(origin+'/__electrical.html');await page.locator('.model-viewer[data-ready="true"]').waitFor()
  const frames=process.argv.includes('--frames');let index=0
  async function capture(count){for(let i=0;i<count;i++){await page.screenshot({path:resolve(output,'frames',String(index++).padStart(3,'0')+'.png')});await page.waitForTimeout(60)}}
  if(frames)await capture(6)
  await page.getByRole('button',{name:'变配电室送电',exact:true}).click()
  if(frames)await capture(42)
  await page.locator('.model-viewer[data-electrical-phase="on"]').waitFor()
  await page.screenshot({path:resolve(output,'变配电室-送电运行-1920x1080.png')})
  await page.getByRole('button',{name:'变配电室断电',exact:true}).click()
  if(frames)await capture(14)
  await page.locator('.model-viewer[data-electrical-phase="off"]').waitFor()
  await page.screenshot({path:resolve(output,'变配电室-断电停止-1920x1080.png')})
  const {realisticScenes}=await server.ssrLoadModule('/src/core/realistic-scene-catalog.ts'),{createRealisticScenePage}=await server.ssrLoadModule('/src/core/realistic-scene-pages.ts'),p=createRealisticScenePage(realisticScenes[6])
  await writeFile(resolve(output,'变配电室-运行效果-可导入项目.json'),JSON.stringify({schema:'xutu-studio',version:1,id:'electrical-room-effects',name:p.name,activePageId:p.id,pages:[p]},null,2))
  if(errors.length)throw new Error(errors.join('\n'))
  console.log(JSON.stringify({output,errors}))
}finally{await browser?.close();await server.close()}
