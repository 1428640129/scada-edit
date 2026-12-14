import {mkdir,writeFile} from 'node:fs/promises'
import {resolve,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createServer} from 'vite'
import vue from '@vitejs/plugin-vue'
import {chromium} from '@playwright/test'
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),output=resolve(root,'output/office-elevator-v1')
await mkdir(resolve(output,'frames'),{recursive:true})
const entry='/__office-entry.js',moduleId='\0office-entry'
const server=await createServer({root,configFile:false,logLevel:'error',plugins:[vue(),{
  name:'office-elevator-preview',configureServer(server){server.middlewares.use('/__office.html',(_req,res)=>{res.setHeader('Content-Type','text/html');res.end(`<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><style>html,body,#app,.model-viewer,.model-renderer{width:100%;height:100%;margin:0;overflow:hidden}canvas{display:block;width:100%;height:100%}</style><div id="app"></div><script type="module" src="${entry}"></script>`)})},
  resolveId(id){if(id===entry)return moduleId},load(id){if(id!==moduleId)return;return `
    import {createApp,h} from 'vue';import ModelWidget from '/src/components/ModelWidget.vue';import '/src/scenes.css';
    import {createWidget} from '/src/core/widgets.ts';import {createModelSettings} from '/src/core/model-catalog.ts';
    createApp({render:()=>h(ModelWidget,{config:{...createWidget('model3d','办公楼 · 科技办公与智能电梯'),model:createModelSettings('environment-building')},dark:true,preview:true})}).mount('#app');
  `},
}],server:{host:'127.0.0.1',port:0}})
let browser
try{
  await server.listen();const origin='http://127.0.0.1:'+server.httpServer.address().port
  browser=await chromium.launch({channel:'chrome',headless:true});const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1})
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.goto(origin+'/__office.html');await page.locator('.model-viewer[data-ready="true"]').waitFor()
  await page.screenshot({path:resolve(output,'办公楼-科技风电梯-1920x1080.png')})
  await page.getByRole('button',{name:'电梯前往5层',exact:true}).click()
  if(process.argv.includes('--frames'))for(let i=0;i<70;i++){
    await page.screenshot({path:resolve(output,'frames',String(i).padStart(3,'0')+'.png')});await page.waitForTimeout(60)
  }
  await page.locator('.model-viewer[data-elevator-floor="5"][data-elevator-phase="idle"]').waitFor({timeout:25000})
  await page.screenshot({path:resolve(output,'办公楼-电梯到达五层-1920x1080.png')})
  const {realisticScenes}=await server.ssrLoadModule('/src/core/realistic-scene-catalog.ts'),{createRealisticScenePage}=await server.ssrLoadModule('/src/core/realistic-scene-pages.ts'),p=createRealisticScenePage(realisticScenes[2])
  await writeFile(resolve(output,'办公楼-科技风电梯-可导入项目.json'),JSON.stringify({schema:'xutu-studio',version:1,id:'office-elevator-modern',name:p.name,activePageId:p.id,pages:[p]},null,2))
  if(errors.length)throw new Error(errors.join('\n'))
  console.log(JSON.stringify({output,errors}))
}finally{await browser?.close();await server.close()}
