import { test, expect, type Page } from '@playwright/test'
const admin='http://localhost:5668', publish='http://localhost:8893'
const P='2014586781924204547', Q='2090394281265471490'

async function setup(page:Page) {
  const calls:string[]=[]
  const state={hold:undefined as Promise<void>|undefined, fail:false}
  await page.addInitScript(()=>{
    const original=Element.prototype.requestFullscreen
    ;(window as any).fullscreenCalls=[]
    Element.prototype.requestFullscreen=function(options) {
      ;(window as any).fullscreenCalls.push({active:navigator.userActivation.isActive,root:this===document.documentElement})
      return original.call(this,options)
    }
    window.open=()=>{(window as any).unexpectedPopup=true;return null}
  })
  await page.routeWebSocket('**/*',()=>{})
  await page.route('**/api/**',async route=>{
    const req=route.request(),url=new URL(req.url())
    if(!url.pathname.startsWith('/api/')) return route.continue()
    const path=url.pathname.slice(4);calls.push(url.port+':'+path)
    const ok=(data:unknown)=>route.fulfill({contentType:'application/json',body:JSON.stringify({code:200,data})})
    if(path==='/auth/code')return ok({captchaEnabled:false})
    if(path==='/scada/getProjectAllTenant')return ok({tenantEnabled:false,voList:[]})
    if(path==='/system/user/getInfo')return ok({roles:['user'],permissions:['*:*:*'],user:{userId:'100',userName:'tester',nickName:'测试账号',tenantId:'826352'}})
    if(path==='/auth/refresh')return ok({access_token:'admin-session'})
    if(path==='/scada/getCurrentTenantProject')return ok({projectId:P,projectPageId:Q,tenantId:'826352'})
    if(path==='/scada/list')return ok({rows:[{projectId:P,projectPageId:Q}],total:1})
    if(path==='/scada/'+P)return ok({projectId:P,projectPageId:Q,projectName:'当前项目'})
    if(path==='/system/menu/getRouters')return ok([
      {name:'Iot',path:'/iot',component:'Layout',meta:{title:'物联管理',icon:'lucide:box'},children:[{name:'Protocol',path:'protocol',component:'iot/protocol/index',meta:{title:'协议',icon:'lucide:file'},children:[]}]},
      {name:'ScadaEditor',path:'/scadaEditor',component:'Layout',meta:{title:'可视化管理',icon:'lucide:layout'},children:[
        {name:'PublishEntry',path:publish,component:'Link',meta:{title:'进入发布页面',link:publish,icon:'lucide:external-link'},children:[]}
      ]}
    ])
    if(path==='/system/menu/list') {
      if(state.hold)await state.hold
      if(state.fail)return route.fulfill({json:{code:500,msg:'发布地址读取失败'}})
      return ok([{menuId:'1000',menuName:'可视化管理',path:'scadaEditor',children:[
        {menuId:'1001',parentId:'1000',menuName:'进入编辑器',path:'http://localhost:8891',orderNum:1},
        {menuId:'1002',parentId:'1000',menuName:'进入发布页面',path:publish,orderNum:2}
      ]}])
    }
    if(path==='/system/menu/1002')return ok({menuId:'1002',parentId:'1000',menuName:'进入发布页面',path:publish,orderNum:2})
    const row={projectId:P,projectPageId:Q,projectPageName:'发布画布',parentId:'-1',type:'2',orderNum:1,deployStatus:'1',componentInfo:JSON.stringify({schema:'xutu-studio',version:1,id:'admin-publish-test',projectId:P,name:'当前项目',activePageId:'main',pages:[{id:'main',name:'发布画布',data:{width:1920,height:1080,scale:1,origin:{x:0,y:0},center:{x:0,y:0},x:0,y:0,pens:[{id:'shape',name:'rectangle',x:200,y:100,width:400,height:200,text:'后台全屏发布画面'}]}}]})}
    if(path==='/projectPage/getProjectPageTree')return ok([row])
    if(path==='/projectPage/'+Q)return ok(row)
    if(path.endsWith('/list'))return route.fulfill({json:{code:200,rows:[],total:0}})
    return ok([])
  })
  await page.goto(admin+'/iot/protocol?t=admin-session')
  const leaf=page.getByRole('menuitem').filter({hasText:'进入发布页面'})
  const parent=page.getByRole('menuitem').filter({hasText:'可视化管理'})
  await expect(leaf.or(parent).first()).toBeVisible({timeout:20000})
  // Mixed top-navigation goes straight to its first leaf; do not click it as
  // setup, because that is already the real published-page action under test.
  const menu=await leaf.isVisible()?leaf:parent
  return {calls,state,menu}
}

test('后台菜单一次点击先原生全屏，再等接口并显示所选租户发布页，退出保留原页面',async({page})=>{
  const b=await setup(page)
  const before=page.url()
  let release!:()=>void
  b.state.hold=new Promise<void>(r=>release=r)
  await b.menu.click()
  await expect.poll(()=>page.evaluate(()=>document.fullscreenElement?.tagName)).toBe('HTML')
  expect(await page.evaluate(()=>(window as any).fullscreenCalls)).toEqual([{active:true,root:true}])
  await expect(page.getByTestId('admin-published-viewer').getByRole('status')).toHaveText('正在打开发布页面…')
  await expect(page.locator('iframe[title="发布系统"]')).toHaveCount(0)
  release();b.state.hold=undefined
  const system=page.frameLocator('iframe[title="发布系统"]')
  const runtime=system.frameLocator('iframe[title="组态发布画面"]')
  await expect(runtime.getByTestId('published-runtime')).toBeVisible({timeout:15000})
  const src=await page.locator('iframe[title="发布系统"]').getAttribute('src')
  expect(new URL(src!).searchParams.get('tenantId')).toBe('826352')
  expect(new URL(src!).searchParams.get('t')).toBe('admin-session')
  expect(page.url()).toBe(before)
  expect(await page.evaluate(()=>(window as any).unexpectedPopup)).toBeUndefined()
  await expect(system.getByRole('button',{name:'全屏查看',exact:true})).toHaveCount(0)
  await page.getByRole('button',{name:'返回后台',exact:true}).click()
  await expect.poll(()=>page.evaluate(()=>!!document.fullscreenElement)).toBe(false)
  await expect(page.locator('iframe[title="发布系统"]')).toHaveCount(0)
  await expect(b.menu).toBeVisible()
  expect(page.url()).toBe(before)
  await b.menu.click()
  await expect(runtime.getByTestId('published-runtime')).toBeVisible()
  await page.evaluate(()=>document.exitFullscreen())
  await expect(page.getByTestId('admin-published-viewer')).toHaveCount(0)
})

test('后台全屏加载中关闭会取消后续iframe创建',async({page})=>{
  const b=await setup(page)
  let release!:()=>void
  b.state.hold=new Promise<void>(r=>release=r)
  await b.menu.click()
  await expect.poll(()=>page.evaluate(()=>!!document.fullscreenElement)).toBe(true)
  await page.getByRole('button',{name:'返回后台',exact:true}).click()
  release();b.state.hold=undefined
  await expect(page.getByTestId('admin-published-viewer')).toHaveCount(0)
  await expect(b.menu).toBeVisible()
  await expect.poll(()=>page.evaluate(()=>!!document.fullscreenElement)).toBe(false)
  expect(await page.evaluate(()=>(window as any).unexpectedPopup)).toBeUndefined()
})


test('后台全屏被浏览器拒绝时仍显示发布画布并可关闭',async({page})=>{
  const b=await setup(page)
  await page.evaluate(()=>{Element.prototype.requestFullscreen=()=>Promise.reject(new DOMException('Denied','NotAllowedError'))})
  await b.menu.click()
  await expect(page.getByRole('status').filter({hasText:'浏览器未允许全屏'})).toHaveText('浏览器未允许全屏，可点击全屏按钮重试。')
  const runtime=page.frameLocator('iframe[title="发布系统"]').frameLocator('iframe[title="组态发布画面"]')
  await expect(runtime.getByTestId('published-runtime')).toBeVisible()
  expect(await page.evaluate(()=>!!document.fullscreenElement)).toBe(false)
  await page.getByRole('button',{name:'返回后台',exact:true}).click()
  await expect(page.getByTestId('admin-published-viewer')).toHaveCount(0)
})
