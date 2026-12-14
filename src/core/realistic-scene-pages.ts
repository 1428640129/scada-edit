import { blankData } from './demo'
import { normalizeSettings } from './page-settings'
import { realisticScenes } from './realistic-scene-catalog'
import { createModelSettings } from './model-catalog'
import { createWidget } from './widgets'
import { uid, type StudioPage, type StudioPen } from './types'
export type RealisticSceneDefinition = typeof realisticScenes[number]
export function createRealisticScenePage(template:RealisticSceneDefinition):StudioPage {
  const scene=realisticScenes.find(s=>s.id===template.id)
  if(!scene)throw new Error('不支持的写实三维场景')
  const pens:StudioPen[]=[{id:uid(),name:'studioWidget',label:scene.name+'写实环境',x:0,y:0,width:1920,height:1080,lineWidth:0,text:'',disableInput:true,
    widget:{...createWidget('model3d',scene.name),theme:'dark',color:'#63827a',model:createModelSettings(scene.kind)}}]
  const data={...blankData('dark'),width:1920,height:1080,pens,background:'#152623',grid:false,rule:false}
  return {id:uid(),name:scene.name+' · 写实环境',data,settings:normalizeSettings({width:1920,height:1080,theme:'dark',followAppearance:false,ruler:false,snapToGrid:false},data)}
}
