import {mkdir,writeFile} from 'node:fs/promises'
import {resolve,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createServer} from 'vite'
import vue from '@vitejs/plugin-vue'
import {chromium} from '@playwright/test'
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),output=resolve(root,'output/smart-park-v1')
await mkdir(output,{recursive:true})
const entry='/__park-entry.js',moduleId='\0park-entry'
const server=await createServer({root,configFile:false,logLevel:'error',plugins:[vue(),{
  name:'smart-park-preview',configureServer(server){server.middlewares.use('/__park.html',(_req,res)=>{res.setHeader('Content-Type','text/html');res.end(`<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><style>html,body,#app,.model-viewer,.model-renderer{width:100%;height:100%;margin:0;overflow:hidden}canvas{display:block;width:100%;height:100%}</style><div id="app"></div><script type="module" src="${entry}"></script>`)})},
  resolveId(id){if(id===entry)return moduleId},load(id){if(id!==moduleId)return;return `
    import {createApp,h,ref} from 'vue';import ModelWidget from '/src/components/ModelWidget.vue';import '/src/scenes.css';
    import {createWidget} from '/src/core/widgets.ts';import {createModelSettings} from '/src/core/model-catalog.ts';
    const dashboard=ref(true);window.showDashboard=value=>dashboard.value=value;
    createApp({render:()=>h(ModelWidget,{config:{...createWidget('model3d','智慧公园'),model:{...createModelSettings('smart-park'),smartParkDashboard:dashboard.value}},dark:true,preview:true})}).mount('#app');
  `},
}],server:{host:'127.0.0.1',port:0}})
let browser
try{
  await server.listen();const origin='http://127.0.0.1:'+server.httpServer.address().port
  browser=await chromium.launch({channel:'chrome',headless:true});const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1})
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.goto(origin+'/__park.html');await page.locator('.model-viewer[data-ready="true"]').waitFor()
  await page.waitForTimeout(350)
  await page.screenshot({path:resolve(output,'智慧公园-喷灌预览-1920x1080.png')})
  await page.getByRole('button',{name:'开启公园照明',exact:true}).click()
  await page.screenshot({path:resolve(output,'智慧公园-照明开启-1920x1080.png')})
  await page.getByRole('button',{name:'关闭全部公园喷灌',exact:true}).click()
  await page.screenshot({path:resolve(output,'智慧公园-喷灌停止-1920x1080.png')})
  if(process.argv.includes('--frames')){
    await mkdir(resolve(output,'frames'),{recursive:true})
    await page.getByRole('button',{name:'开启全部公园喷灌',exact:true}).click()
    for(let i=0;i<36;i++){await page.screenshot({path:resolve(output,'frames',String(i).padStart(3,'0')+'.png')});await page.waitForTimeout(60)}
  }
  await page.evaluate(()=>window.showDashboard(false));await page.waitForTimeout(100)
  await page.screenshot({path:resolve(output,'智慧公园-纯三维场景-1920x1080.png')})
  const {createSmartParkPage}=await server.ssrLoadModule('/src/core/smart-park-page.ts'),p=createSmartParkPage()
  await writeFile(resolve(output,'智慧公园-可导入项目.json'),JSON.stringify({schema:'xutu-studio',version:1,id:'smart-park-v1',name:'智慧公园三维交互示例',activePageId:p.id,pages:[p]},null,2))
  await writeFile(resolve(output,'使用说明.txt'),'智慧公园 · 浏览器原生三维交互示例\n1920 × 1080，可旋转、缩放；4组粒子喷灌独立启停，12组照明开关，设备分类筛选和定位。\n编辑器入口：场景 → 写实三维 → 智慧公园 · 数字孪生；也可导入本目录项目 JSON。\n模型属性可切换面板显示、默认喷灌运行和默认灯光状态；3D模型库可添加纯三维公园。\n面板中的数量对应示例模型，未接入真实后台；摄像、广播、环境数据需要后续对接。\n这是程序化三维示例。达到 UE 参考图相同的近景写实度仍需高精度植被、建筑和 PBR 材质或 UE 渲染服务。\n')
  if(errors.length)throw new Error(errors.join('\n'))
  console.log(JSON.stringify({output,errors}))
}finally{await browser?.close();await server.close()}
