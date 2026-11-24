import { createWidget } from '../src/core/widgets'
import { test, expect, type Page } from '@playwright/test'
const host='http://localhost:8893', P='2014586781924204547', Q='2110930538751578113', R='2110930538751578114'
const url=host+'/?projectId='+P+'&projectPageId='+Q

async function backend(page: Page, admin = false) {
  const calls: { port: string; path: string; method: string; body: any; token: string }[]=[]
  const state={badPassword:false, published:true, second:false, valid:new Set<string>(), superadmin:false, userTenant:'000000', tenants:[] as {tenantId:string;projectId:string;projectPageId:string;companyName:string}[], selectedTenant:'', failTenantSwitch:false, defaultPageId:Q, adminDefaultProject:P, nullPages:new Set<string>(), hold: undefined as Promise<void>|undefined}
  await page.route('**/api/**',async route=>{
    const req=route.request(), parsed=new URL(req.url())
    if(!parsed.pathname.startsWith('/api/')) return route.continue()
    const path=parsed.pathname.slice(4), token=(req.headers().authorization||'').replace(/^Bearer\s+/i,'')
    calls.push({port:parsed.port,path,method:req.method(),body:req.postDataJSON(),token})
    const ok=(data:unknown)=>route.fulfill({contentType:'application/json',body:JSON.stringify({code:200,data}).replace(/"(\d{19})"/g,'$1')})
    if(path==='/auth/code') return ok({captchaEnabled:false})
    if(path==='/scada/getProjectAllTenant') return ok({tenantEnabled:state.tenants.length>0,voList:state.tenants})
    if(path==='/auth/login') {
      if(state.badPassword) return route.fulfill({json:{code:500,msg:'账号密码不正确'}})
      state.valid.add('published-session'); return ok({access_token:'published-session'})
    }
    if(path==='/auth/logout') {state.valid.delete(token);return ok(true)}
    if(!state.valid.has(token)) return route.fulfill({status:401,json:{code:401,msg:'登录已过期'}})
    if(path==='/system/user/getInfo') {
      if(state.hold) await state.hold
      return ok({roles:[state.superadmin?'superadmin':admin?'admin':'user'],permissions:['*:*:*'],user:{userId:'100',userName:'tester',nickName:'发布账号',tenantId:state.userTenant}})
    }
    if(path==='/auth/refresh') {state.valid.add('renewed-session');state.valid.delete(token);return ok({access_token:'renewed-session'})}
    if(path.startsWith('/system/tenant/dynamic/')) {
      if(state.failTenantSwitch) return route.fulfill({json:{code:500,msg:'租户切换失败'}})
      state.selectedTenant=path.split('/').at(-1)!
      return ok(true)
    }
    if(path==='/scada/getCurrentTenantProject') return ok({projectId:P,projectPageId:state.defaultPageId,...(state.tenants.length?{tenantId:state.selectedTenant||state.userTenant}:{})})
    if(path==='/scada/list') return ok({rows:[{projectId:state.adminDefaultProject,projectPageId:state.defaultPageId}],total:1})
    if(path==='/scada/'+P) return ok({projectId:P,projectPageId:state.defaultPageId,projectName:'发布系统'})
    const row={projectId:P,projectPageId:Q,projectPageName:'已发布画面',type:'2',parentId:'-1',orderNum:1,deployStatus:state.published?'1':'0',
      componentInfo:JSON.stringify({schema:'xutu-studio',version:1,id:'system-test',projectId:P,name:'发布系统',activePageId:'main',pages:[{
        id:'main',name:'已发布画面',data:{width:1920,height:1080,scale:1,x:0,y:0,origin:{x:0,y:0},center:{x:0,y:0},background:'#ffffff',pens:[{
          id:'title',name:'rectangle',x:300,y:100,width:500,height:120,text:'独立发布系统内容',background:'#dce7ff',
        }, ...(state.second?[{id:'menu',name:'studioWidget',x:0,y:0,width:260,height:1080,widget:createWidget('menu','菜单')}]:[])]},
      }]})}
    const other={...row,projectPageId:R,projectPageName:'设备页',componentInfo:JSON.stringify({schema:'xutu-studio',version:1,id:'system-test',projectId:P,name:'发布系统',activePageId:'other',pages:[{id:'other',name:'设备页',data:{width:1920,height:1080,scale:1,x:0,y:0,origin:{x:0,y:0},center:{x:0,y:0},pens:[{id:'other-title',name:'rectangle',x:100,y:100,width:400,height:100,text:'设备页'}]}}]})}
    if(path==='/projectPage/getProjectPageTree') return ok(state.second?[row,other]:[row])
    if(path.startsWith('/projectPage/')&&state.nullPages.has(path.slice(13))) return ok(null)
    if(path==='/projectPage/'+R&&state.second) return ok(other)
    if(path==='/projectPage/'+Q) return ok(row)
    return route.fulfill({json:{code:500,msg:'未模拟接口 '+path}})
  })
  return {calls,state}
}
async function form(page:Page) {
  await expect(page.getByPlaceholder('请输入用户名')).toBeVisible()
  await page.getByPlaceholder('请输入用户名').fill('tester')
  await page.getByPlaceholder('密码',{exact:true}).fill('test-password')
}
async function login(page:Page) {await form(page);await page.getByRole('button',{name:'login',exact:true}).click()}
async function runtime(page:Page) {
  const child=page.frameLocator('iframe[title="组态发布画面"]')
  await expect(child.getByTestId('published-runtime')).toBeVisible()
  return child
}

test('独立系统沿用参考登录页，编辑器登录不会跳过发布系统登录',async({page})=>{
  const b=await backend(page)
  await page.addInitScript(()=>sessionStorage.setItem('scada-studio.auth.v1',JSON.stringify({token:'editor-session'})))
  await page.goto(url)
  await expect(page.getByPlaceholder('请输入用户名')).toBeVisible()
  await expect(page.locator('iframe')).toHaveCount(0)
  expect(b.calls.every(c=>['/auth/code','/scada/getProjectAllTenant'].includes(c.path))).toBe(true)
})

test('登录先经后台验证再显示指定已发布页面，长整数ID不丢失且纯画布无顶部栏',async({page})=>{
  const b=await backend(page)
  let release!:()=>void
  b.state.hold=new Promise<void>(r=>release=r)
  await page.goto(url);await login(page)
  await expect.poll(()=>b.calls.some(c=>c.path==='/system/user/getInfo')).toBe(true)
  await expect(page.locator('iframe')).toHaveCount(0)
  expect(b.calls.filter(c=>c.path.startsWith('/projectPage'))).toHaveLength(0)
  release();b.state.hold=undefined
  const child=await runtime(page)
  await expect(child.locator('header')).toHaveCount(0)
  await expect(child.getByRole('button',{name:'系统账号菜单',exact:true})).toHaveCount(0)
  await expect(child.locator('.studio-shell')).toHaveCount(0)
  expect(b.calls.filter(c=>c.port==='8891'&&!['/auth/code','/scada/getProjectAllTenant'].includes(c.path)).every(c=>c.token==='published-session')).toBe(true)
  expect(b.calls.some(c=>c.path==='/projectPage/'+Q)).toBe(true)
  expect(b.calls.find(c=>c.path==='/auth/login')!.body).toMatchObject({username:'tester',password:'test-password',grantType:'password'})
  const frame=page.frames().find(f=>f.url().startsWith('http://localhost:8891/preview'))!
  expect(frame.url()).not.toContain('token=')
  expect(frame.url()).toContain('projectPageId='+Q)
  for(const size of [{width:1366,height:768},{width:2560,height:1080}]) {
    await page.setViewportSize(size)
    await expect.poll(async()=>Math.round((await page.locator('iframe').boundingBox())!.height)).toBe(size.height)
    await expect.poll(async()=>frame.evaluate(()=>{
      const m=(window as any).meta2d,d=m.store.data
      return Math.round(d.height*d.scale)
    })).toBe(size.height)
  }
  await page.screenshot({path:test.info().outputPath('published-system.png')})
})

for(const admin of [false,true]) test((admin?'管理员':'普通账号')+'登录后自动显示默认项目',async({page})=>{
  const b=await backend(page,admin)
  await page.goto(host);await login(page);await runtime(page)
  expect(b.calls.some(c=>c.port==='8893'&&c.path===(admin?'/scada/list':'/scada/getCurrentTenantProject'))).toBe(true)
  const frame=page.frames().find(f=>f.url().startsWith('http://localhost:8891/preview'))!
  expect(new URL(frame.url()).searchParams.get('projectId')).toBe(P)
  expect(new URL(frame.url()).searchParams.get('projectPageId')).toBe(Q)
})

test('密码错误不能进入运行页面，登录后也不能读取未发布页面',async({page})=>{
  const b=await backend(page);b.state.badPassword=true
  await page.goto(url);await login(page)
  await expect(page.getByText('账号密码不正确',{exact:true})).toBeVisible()
  await expect(page.locator('iframe')).toHaveCount(0)
  expect(b.calls.some(c=>c.path.startsWith('/projectPage'))).toBe(false)
  b.state.badPassword=false;b.state.published=false
  await login(page)
  const child=page.frameLocator('iframe[title="组态发布画面"]')
  await expect(child.getByText('该页面尚未发布或已经下架',{exact:true})).toBeVisible()
  await expect(child.getByTestId('published-runtime')).toHaveCount(0)
})

test('运行会话续期同步发布系统且不重建iframe，过期返回宿主登录后可回原页面',async({page})=>{
  const b=await backend(page)
  await page.goto(url);await login(page);await runtime(page)
  const frame=page.frames().find(f=>f.url().startsWith('http://localhost:8891/preview'))!
  const original=await page.locator('iframe').getAttribute('src')
  await frame.evaluate(async()=>{
    const path='/src/stores/auth.ts';const {useAuthStore}=await import(/* @vite-ignore */path)
    await useAuthStore().refresh()
  })
  await page.evaluate(async()=>{
    const path='/src/store/auth.ts';const {useAuthStore}=await import(/* @vite-ignore */path)
    await useAuthStore().fetchUserInfo()
  })
  expect(b.calls.filter(c=>c.port==='8893'&&c.path==='/system/user/getInfo').at(-1)!.token).toBe('renewed-session')
  expect(await page.locator('iframe').getAttribute('src')).toBe(original)
  b.state.valid.clear()
  await frame.evaluate(async()=>{
    const path='/src/stores/auth.ts';const {useAuthStore}=await import(/* @vite-ignore */path)
    await useAuthStore().refresh()
  })
  await expect(page.getByPlaceholder('请输入用户名')).toBeVisible()
  await expect(page.locator('iframe')).toHaveCount(0)
  expect(page.url()).toContain('projectId='+P)
  await login(page);await runtime(page)
})

test('发布端刷新必须重新校验缓存会话，失效缓存不能显示画面',async({page})=>{
  const b=await backend(page)
  await page.goto(url);await login(page);await runtime(page)
  b.state.valid.clear()
  await page.reload()
  await expect(page.getByPlaceholder('请输入用户名')).toBeVisible()
  await expect(page.locator('iframe')).toHaveCount(0)
})


test('画布内菜单切页同步系统地址，发布系统刷新后保留当前画布',async({page})=>{
  const b=await backend(page);b.state.second=true
  await page.goto(url);await login(page)
  const child=await runtime(page)
  await child.getByRole('button',{name:'设备页',exact:true}).click()
  await expect.poll(()=>new URL(page.url()).searchParams.get('projectPageId')).toBe(R)
  await page.reload();await runtime(page)
  const frame=page.frames().find(f=>f.url().startsWith('http://localhost:8891/preview'))!
  expect(new URL(frame.url()).searchParams.get('projectPageId')).toBe(R)
})


test('编辑器查看页面一次点击直接全屏，发布端仍独立登录，退出保留设计数据', async ({page}) => {
  const b = await backend(page)
  await page.addInitScript(() => {
    const original = Element.prototype.requestFullscreen
    ;(window as any).fullscreenCalls = []
    Element.prototype.requestFullscreen = function (options) {
      ;(window as any).fullscreenCalls.push({ active: navigator.userActivation.isActive, root: this === document.documentElement })
      return original.call(this, options)
    }
  })
  b.state.valid.add('editor-session')
  await page.addInitScript(() => {
    if (location.port === '8891') sessionStorage.setItem('scada-studio.auth.v1', JSON.stringify({ token: 'editor-session' }))
  })
  await page.goto('http://localhost:8891/?projectId='+P+'&projectPageId='+Q)
  const link = page.getByRole('button', {name:'查看页面',exact:true})
  await expect(link).toBeVisible()
  const before = await page.evaluate(() => (window as any).meta2d.getPenRect((window as any).meta2d.store.pens.title))
  const editorAddress = page.url()
  await link.click()
  await expect.poll(() => page.evaluate(() => document.fullscreenElement?.tagName)).toBe('HTML')
  expect(page.url()).toBe(editorAddress)
  expect(await page.evaluate(() => (window as any).fullscreenCalls)).toEqual([{ active: true, root: true }])
  await expect(page.getByRole('button',{name:'全屏查看页面',exact:true})).toHaveCount(0)
  const system = page.frameLocator('iframe[title="发布系统"]')
  await expect(system.getByPlaceholder('请输入用户名')).toBeVisible()
  await expect(system.locator('iframe[title="组态发布画面"]')).toHaveCount(0)
  await system.getByPlaceholder('请输入用户名').fill('tester')
  await system.getByPlaceholder('密码', {exact:true}).fill('test-password')
  await system.getByRole('button',{name:'login',exact:true}).click()
  const child = system.frameLocator('iframe[title="组态发布画面"]')
  await expect(child.getByTestId('published-runtime')).toBeVisible()
  const box = await page.locator('iframe[title="发布系统"]').boundingBox()
  const viewport = page.viewportSize()!
  expect(box).toMatchObject({x:0,y:0,width:viewport.width,height:viewport.height})
  const renderer = page.frames().find(f=>f.url().startsWith('http://localhost:8891/preview'))!
  const ratio = await renderer.evaluate(() => {const d=(window as any).meta2d.store.data;return d.width/d.height})
  expect(ratio).toBeCloseTo(1920/1080,5)
  await page.getByRole('button',{name:'返回编辑器',exact:true}).click()
  await expect.poll(()=>page.evaluate(()=>!!document.fullscreenElement)).toBe(false)
  await expect(page.locator('iframe[title="发布系统"]')).toHaveCount(0)
  expect(await page.evaluate(() => (window as any).meta2d.getPenRect((window as any).meta2d.store.pens.title))).toEqual(before)
  await expect(link).toBeVisible()
  await link.press('Enter')
  await expect.poll(() => page.evaluate(() => document.fullscreenElement?.tagName)).toBe('HTML')
  await expect(child.getByTestId('published-runtime')).toBeVisible()
  await page.evaluate(() => document.exitFullscreen())
  await expect(page.locator('iframe[title="发布系统"]')).toHaveCount(0)
})


test('发布端自行登录默认原生全屏，退出和菜单切页不重建运行框架', async ({ page }) => {
  const b=await backend(page); b.state.second=true
  await page.goto(url); await login(page)
  const child=await runtime(page)
  const original=await page.locator('iframe').getAttribute('src')
  await expect.poll(()=>page.evaluate(()=>document.fullscreenElement?.tagName)).toBe('HTML')
  await expect(page.getByRole('button',{name:'退出全屏',exact:true})).toBeVisible()
  expect(await page.locator('iframe').getAttribute('src')).toBe(original)
  await child.getByRole('button',{name:'设备页',exact:true}).click()
  await expect.poll(()=>new URL(page.url()).searchParams.get('projectPageId')).toBe(R)
  expect(await page.evaluate(()=>!!document.fullscreenElement)).toBe(true)
  await page.getByRole('button',{name:'退出全屏',exact:true}).click()
  await expect.poll(()=>page.evaluate(()=>!!document.fullscreenElement)).toBe(false)
  await expect(page.getByRole('button',{name:'全屏查看',exact:true})).toBeVisible()
  await page.getByRole('button',{name:'全屏查看',exact:true}).click()
  await expect.poll(()=>page.evaluate(()=>!!document.fullscreenElement)).toBe(true)
  await page.evaluate(()=>document.exitFullscreen())
  await expect(page.getByRole('button',{name:'全屏查看',exact:true})).toBeVisible()
  expect(await page.locator('iframe').getAttribute('src')).toBe(original)
})

test('直接发布端全屏失败保持画布和重试入口，不误报已全屏', async ({page}) => {
  await backend(page)
  await page.addInitScript(()=>{Element.prototype.requestFullscreen=()=>Promise.reject(new DOMException('Denied','NotAllowedError'))})
  await page.goto(url); await login(page); const child=await runtime(page)
  await page.getByRole('button',{name:'全屏查看',exact:true}).click()
  await expect(page.getByRole('status')).toHaveText('浏览器未允许全屏，请重试或按 F11 全屏。')
  expect(await page.evaluate(()=>!!document.fullscreenElement)).toBe(false)
  await expect(child.getByTestId('published-runtime')).toBeVisible()
  await expect(page.getByRole('button',{name:'全屏查看',exact:true})).toBeEnabled()
})


test('后台 t 和 tenantId 入口先切租户，忽略失效默认页，不回退管理员首个项目', async ({page}) => {
  const b=await backend(page,true)
  b.state.superadmin=true; b.state.defaultPageId='2034868386516828162'; b.state.adminDefaultProject='7777777777777777777'
  b.state.tenants=[{tenantId:'826352',projectId:P,projectPageId:b.state.defaultPageId,companyName:'后台所选项目'}]
  b.state.valid.add('backend-session')
  await page.goto(host+'/?t=backend-session&tenantId=826352#/')
  await runtime(page)
  expect(page.url()).not.toContain('backend-session')
  const paths=b.calls.map(c=>c.path)
  const toggle=paths.indexOf('/system/tenant/dynamic/826352')
  expect(toggle).toBeGreaterThan(paths.indexOf('/system/user/getInfo'))
  expect(paths.indexOf('/scada/getCurrentTenantProject')).toBeGreaterThan(toggle)
  expect(paths.findIndex(p=>p.startsWith('/projectPage/'))).toBeGreaterThan(toggle)
  expect(paths).not.toContain('/scada/list')
  expect(paths).not.toContain('/projectPage/2034868386516828162')
  const renderer=page.frames().find(f=>f.url().startsWith('http://localhost:8891/preview'))!
  expect(new URL(renderer.url()).searchParams.get('projectPageId')).toBe(Q)
  b.state.selectedTenant='other'
  const count=b.calls.filter(c=>c.path==='/system/tenant/dynamic/826352').length
  await page.reload(); await runtime(page)
  expect(b.calls.filter(c=>c.path==='/system/tenant/dynamic/826352').length).toBe(count+1)
})

test('普通账号租户入口保留原登录，不切换其他租户或打开默认管理员项目', async ({page}) => {
  const b=await backend(page)
  b.state.userTenant='826352'; b.state.valid.add('backend-session')
  await page.goto(host+'/?t=backend-session&tenantId=826352#/'); await runtime(page)
  expect(b.calls.some(c=>c.path.startsWith('/system/tenant/dynamic/'))).toBe(false)
  expect(b.calls.some(c=>c.path==='/scada/list')).toBe(false)
})

test('租户切换失败明确阻止加载，保留登录且不回退其他项目', async ({page}) => {
  const b=await backend(page,true)
  b.state.superadmin=true; b.state.failTenantSwitch=true
  b.state.tenants=[{tenantId:'826352',projectId:P,projectPageId:Q,companyName:'所选项目'}]
  b.state.valid.add('backend-session')
  await page.goto(host+'/?t=backend-session&tenantId=826352#/')
  await expect(page.getByRole('alert')).toContainText('租户切换失败')
  await expect(page.locator('iframe')).toHaveCount(0)
  expect(b.calls.some(c=>c.path==='/scada/list'||c.path.startsWith('/projectPage/'))).toBe(false)
})

test('普通账号不能借 tenantId 打开其他租户', async ({page}) => {
  const b=await backend(page); b.state.valid.add('backend-session')
  await page.goto(host+'/?t=backend-session&tenantId=826352#/')
  await expect(page.getByRole('alert')).toContainText('当前账号无权访问后台选择的项目')
  await expect(page.locator('iframe')).toHaveCount(0)
  expect(b.calls.some(c=>c.path.startsWith('/projectPage/'))).toBe(false)
})

test('明确指定不存在的页面返回具体提示，不替换成其他已发布页', async ({page}) => {
  const b=await backend(page); b.state.second=true; b.state.nullPages.add(Q)
  await page.goto(url); await login(page)
  const child=page.frameLocator('iframe[title="组态发布画面"]')
  await expect(child.getByRole('alert')).toContainText('页面不存在或当前账号无权访问')
  await expect(child.getByTestId('published-runtime')).toHaveCount(0)
})


test('自行登录在认证请求完成前用有效点击唤起全屏，成功后保持全屏', async ({ page }) => {
  const b = await backend(page)
  let release!: () => void
  b.state.hold = new Promise<void>(resolve => { release = resolve })
  await page.addInitScript(() => {
    const original = Element.prototype.requestFullscreen
    ;(window as any).loginFullscreenCalls = []
    Element.prototype.requestFullscreen = function (options) {
      ;(window as any).loginFullscreenCalls.push({ active: navigator.userActivation.isActive, root: this === document.documentElement })
      return original.call(this, options)
    }
  })
  await page.goto(url)
  await login(page)
  await expect.poll(() => page.evaluate(() => document.fullscreenElement?.tagName)).toBe('HTML')
  expect(await page.evaluate(() => (window as any).loginFullscreenCalls)).toEqual([{ active: true, root: true }])
  await expect(page.locator('iframe')).toHaveCount(0)
  release(); b.state.hold = undefined
  await runtime(page)
  expect(await page.evaluate(() => document.fullscreenElement?.tagName)).toBe('HTML')
  await expect(page.getByRole('button', { name: '退出全屏', exact: true })).toBeVisible()
})

test('自行登录失败退出本次唤起的全屏，回到账号输入重试', async ({ page }) => {
  const b = await backend(page); b.state.badPassword = true
  await page.goto(url); await login(page)
  await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(false)
  await expect(page.getByPlaceholder('请输入用户名')).toBeVisible()
  await expect(page.locator('iframe')).toHaveCount(0)
  b.state.badPassword = false
  await login(page); await runtime(page)
  await expect.poll(() => page.evaluate(() => document.fullscreenElement?.tagName)).toBe('HTML')
})

test('键盘提交发布端登录同样直接进入全屏', async ({ page }) => {
  await backend(page)
  await page.goto(url); await form(page)
  await page.getByPlaceholder('密码', { exact: true }).press('Enter')
  await runtime(page)
  await expect.poll(() => page.evaluate(() => document.fullscreenElement?.tagName)).toBe('HTML')
})
