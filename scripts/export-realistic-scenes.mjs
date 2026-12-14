import {mkdir,writeFile,readFile} from 'node:fs/promises'
import {resolve,dirname} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {createServer} from 'vite'
import vue from '@vitejs/plugin-vue'
import {chromium} from '@playwright/test'
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),output=resolve(root,'output/realistic-scenes-v2')
for(const folder of ['png','jpg','glb'])await mkdir(resolve(output,folder),{recursive:true})
const entry='/__realistic-export.js',moduleId='\0realistic-export'
const server=await createServer({root,configFile:false,logLevel:'error',plugins:[vue(),{
  name:'realistic-export',configureServer(server){server.middlewares.use('/__realistic-export.html',(_req,res)=>{res.setHeader('Content-Type','text/html');res.end(`<!doctype html><html><link rel="icon" href="data:,"><style>html,body,#app,.model-viewer,.model-renderer{width:100%;height:100%;margin:0}canvas{width:100%;height:100%;display:block}.plant-model-tools,.model-reset,.model-load-status{display:none!important}</style><div id="app"></div><script type="module" src="${entry}"></script></html>`)})},
  resolveId(id){if(id===entry)return moduleId},load(id){if(id!==moduleId)return;return `
    import {createApp,h} from 'vue';import {Box3,Vector3,Mesh} from 'three';
    import ModelWidget from '/src/components/ModelWidget.vue';import '/src/scenes.css';
    import {createWidget} from '/src/core/widgets.ts';import {createModelSettings} from '/src/core/model-catalog.ts';
    import {realisticScenes} from '/src/core/realistic-scene-catalog.ts';
    import {createModelGeometry,disposeModelGeometry} from '/src/core/industrial-model-geometry.ts';
    import {exportEnvironmentScene,updateEnvironmentScene} from '/src/core/environment-scenes.ts';
    const kind=new URLSearchParams(location.search).get('kind');
    createApp({render:()=>h(ModelWidget,{config:{...createWidget('model3d',realisticScenes.find(s=>s.kind===kind).name),model:createModelSettings(kind)},dark:false,preview:false})}).mount('#app');
    window.exportScene=async()=>{
      const model=createModelGeometry(kind,'#63827a',false);updateEnvironmentScene(model,0,false,false,true);
      try{
        let meshes=0,triangles=0,rotors=0;
        model.traverse(o=>{if(o.isMesh){meshes++;triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3*(o.isInstancedMesh?o.count:1)}if(o.name.startsWith('Rotor_'))rotors++});
        const size=new Box3().setFromObject(model).getSize(new Vector3()).toArray();
        const bytes=new Uint8Array(await exportEnvironmentScene(model));
        let text='';for(let i=0;i<bytes.length;i+=8192)text+=String.fromCharCode(...bytes.subarray(i,i+8192));
        return {base64:btoa(text),meshes,triangles,rotors,size,bytes:bytes.length};
      }finally{disposeModelGeometry(model)}
    }
  `},
}],server:{host:'127.0.0.1',port:0}})
let browser
try{
  await server.listen();const origin='http://127.0.0.1:'+server.httpServer.address().port
  const {realisticScenes}=await server.ssrLoadModule('/src/core/realistic-scene-catalog.ts')
  const {createRealisticScenePage}=await server.ssrLoadModule('/src/core/realistic-scene-pages.ts')
  browser=await chromium.launch({channel:'chrome',headless:true})
  const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1})
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  const records=[]
  const requested=process.argv.slice(2)
  const previous=requested.length?JSON.parse(await readFile(resolve(output,'manifest.json'),'utf8')).scenes:[]
  for(const [index,scene]of realisticScenes.entries()){
    if(requested.length&&!requested.includes(scene.kind)){
      const cached=previous.find(s=>s.kind===scene.kind)
      if(!cached)throw new Error('Missing cached scene: '+scene.kind)
      records.push({...cached,...scene});continue
    }
    const stem=String(index+1).padStart(2,'0')+'_'+scene.name
    await page.goto(origin+'/__realistic-export.html?kind='+scene.kind)
    await page.locator('.model-viewer[data-ready="true"]').waitFor();await page.waitForTimeout(120)
    await page.screenshot({path:resolve(output,'png',stem+'_1920x1080.png')})
    await page.screenshot({path:resolve(output,'jpg',stem+'_1920x1080.jpg'),type:'jpeg',quality:92})
    const exported=await page.evaluate(()=>window.exportScene())
    await writeFile(resolve(output,'glb',stem+'.glb'),Buffer.from(exported.base64,'base64'))
    delete exported.base64;records.push({...scene,...exported});console.log(scene.name+': '+exported.meshes+' meshes, '+(exported.bytes/1024/1024).toFixed(2)+' MB')
  }
  if(errors.length)throw new Error(errors.join('\n'))
  const pages=realisticScenes.map(createRealisticScenePage)
  await writeFile(resolve(output,'十套写实环境-可导入项目.json'),JSON.stringify({schema:'xutu-studio',version:1,id:'realistic-scenes-v2',name:'十套写实环境',activePageId:pages[0].id,pages},null,2))
  await writeFile(resolve(output,'manifest.json'),JSON.stringify({version:2,previewSize:[1920,1080],scenes:records,errors},null,2))
  const html=`<!doctype html><meta charset="utf-8"><title>10套写实三维场景</title><style>*{box-sizing:border-box}body{margin:0;background:#eaf0f5;color:#294056;font:18px 'Microsoft YaHei',sans-serif;padding:32px}h1{font-size:36px;margin:5px 0 12px}p{color:#708299;font-size:16px}.grid{display:grid;grid-template-columns:repeat(5,1fr);gap:18px;margin-top:28px}.card{background:white;border:1px solid #d3deea;border-radius:16px;overflow:hidden}.card img{display:block;width:100%;aspect-ratio:16/9;object-fit:cover}.copy{padding:14px}.copy strong{display:block;font-size:19px}.copy p{font-size:13px;min-height:38px;line-height:1.6}a{color:#476d99;text-decoration:none;font-size:13px}.sub{letter-spacing:3px;font-size:13px;color:#6783a7}</style><div class="sub">REALISTIC ENVIRONMENTS / VOL. 02</div><h1>常用组态场景 · 写实环境</h1><p>10 套完整环境 · 地景植被 / 工业材质 / 环境光影 · 1920 × 1080 预览 + GLB 模型</p><div class="grid">${records.map((s,i)=>{const stem=String(i+1).padStart(2,'0')+'_'+s.name;return `<article class="card"><a href="png/${stem}_1920x1080.png"><img src="jpg/${stem}_1920x1080.jpg"></a><div class="copy"><strong>${String(i+1).padStart(2,'0')} ${s.name}</strong><p>${s.description}</p><a href="glb/${stem}.glb" download>下载 GLB</a> · <a href="png/${stem}_1920x1080.png">查看大图</a></div></article>`}).join('')}</div><p>在编辑器“场景 → 写实三维”中使用。原版保留在3D模型的原场景模型分类。新版设备、管线、墙体均为独立命名网格；在运行预览中旋转、缩放，并使用各场景适用的运行控制。</p>`
  await writeFile(resolve(output,'index.html'),html)
  await page.goto(pathToFileURL(resolve(output,'index.html')).href);await page.waitForFunction(()=>Array.from(document.images).every(i=>i.complete));await page.screenshot({path:resolve(output,'十套写实三维场景总览.png')})
}finally{await browser?.close();await server.close()}
