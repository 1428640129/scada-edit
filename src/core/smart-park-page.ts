import { blankData } from './demo'
import { normalizeSettings } from './page-settings'
import { createModelSettings } from './model-catalog'
import { createWidget } from './widgets'
import { uid, type StudioPage, type StudioPen } from './types'
export function createSmartParkPage():StudioPage {
  const pen:StudioPen={id:uid(),name:'studioWidget',label:'智慧公园三维交互',x:0,y:0,width:1920,height:1080,lineWidth:0,text:'',disableInput:true,
    widget:{...createWidget('model3d','智慧公园数字孪生平台'),theme:'dark',color:'#63d5df',model:{...createModelSettings('smart-park'),smartParkDashboard:true}}}
  const data={...blankData('dark'),width:1920,height:1080,pens:[pen],background:'#0c191a',grid:false,rule:false}
  return {id:uid(),name:'智慧公园 · 三维交互',data,settings:normalizeSettings({width:1920,height:1080,theme:'dark',followAppearance:false,ruler:false,snapToGrid:false},data)}
}
