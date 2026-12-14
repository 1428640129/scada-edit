import { isRealisticModel, realisticModelKinds, realisticScenes, legacySceneModels } from './realistic-scene-catalog'
import { environmentModelKinds, isEnvironmentModel } from './environment-catalog'
export const modelKinds = [
  'park',
  'building',
  'city',
  'tower',
  'bim',
  'twin',
  'factory',
  'campus',
  'hvac',
  'chiller-plant',
  'smart-park',
  ...realisticModelKinds,
  ...environmentModelKinds,
] as const
export type ModelKind = (typeof modelKinds)[number]
export const chillerParts = [
  { value: 'plant', label: '完整冷站' },
  { value: 'chiller', label: '冷水机组' },
  { value: 'pump', label: '循环水泵' },
  { value: 'tank', label: '稳压罐' },
  { value: 'exchanger', label: '板式换热器' },
  { value: 'cabinet', label: '控制柜' },
] as const
export type ChillerPart = (typeof chillerParts)[number]['value']
export interface ModelSettings {
  kind: ModelKind
  view: 'perspective' | 'front' | 'top'
  autoRotate: boolean
  showGrid: boolean
  processRunning?: boolean
  processSpeed?: number
  flowReverse?: boolean
  part?: ChillerPart
  parkWaterRunning?: boolean
  parkLightsOn?: boolean
  sceneWaterRunning?: boolean
  sceneLightsOn?: boolean
  smartParkDashboard?: boolean
}
export const modelCatalog: {
  kind: ModelKind
  name: string
  category: string
  description: string
  color: string
}[] = [
  {kind:'smart-park',name:'智慧公园（喷灌交互）',category:'建筑园区',description:'草坪、乔木、环形园路、粒子喷灌与照明开关；支持数字孪生面板',color:'#63a57d'},
  {
    kind: 'park',
    name: '智慧软件园',
    category: '建筑园区',
    description: '软件园实景模型，支持水面波纹与楼宇灯光开关',
    color: '#55dce5',
  },
  {
    kind: 'building',
    name: '楼宇建筑',
    category: '建筑园区',
    description: '办公楼与附属建筑',
    color: '#5e9bf7',
  },
  {
    kind: 'city',
    name: '城市建筑群',
    category: '建筑园区',
    description: '多层级城市楼群与道路总览',
    color: '#7188a2',
  },
  {
    kind: 'tower',
    name: '商务高楼',
    category: '建筑园区',
    description: '玻璃幕墙塔楼与商业裙房',
    color: '#4a83b6',
  },
  {
    kind: 'bim',
    name: 'BIM 楼层',
    category: 'BIM楼层',
    description: '建筑楼层、房间隔墙与核心筒',
    color: '#8b9aab',
  },
  {
    kind: 'twin',
    name: '数字孪生楼宇',
    category: '数字孪生',
    description: '蓝色发光楼宇与数据底座',
    color: '#19b9f3',
  },
  {
    kind: 'factory',
    name: '工业厂房',
    category: '工业设备',
    description: '厂房、储罐与生产设施',
    color: '#41bda2',
  },
  {
    kind: 'campus',
    name: '校园建筑群',
    category: '建筑园区',
    description: '教学楼、活动场地与绿化',
    color: '#7998f5',
  },
  {
    kind: 'hvac',
    name: '冷水机组',
    category: '工业设备',
    description: '机组、循环管路与控制柜',
    color: '#41b8d8',
  },
  {
    kind: 'chiller-plant',
    name: '磨砂冷站',
    category: '原场景模型',
    description: '灰白磨砂机房、工业蓝设备、九叶轮启停与水流；可单独放置机组、水泵、水罐、板换和控制柜',
    color: '#3d69a0',
  },
  ...legacySceneModels.map(scene=>({kind:scene.kind,name:scene.name+'（原三维）',category:'原场景模型',description:scene.description,color:'#3d69a0'})).filter(scene=>scene.kind!=='chiller-plant'),
  ...realisticScenes.map(scene=>({kind:scene.kind,name:scene.name+'（写实环境）',category:'写实环境',description:scene.description,color:'#63827a'})),
]
export function createModelSettings(kind: ModelKind = 'building'): ModelSettings {
  return { kind, view: 'perspective', autoRotate: false, showGrid: !isRealisticModel(kind) && kind !== 'smart-park',
    ...(kind === 'smart-park' ? {sceneWaterRunning:true,sceneLightsOn:false,smartParkDashboard:false} : {}),
    ...((realisticModelKinds as readonly string[]).includes(kind) ? {processRunning:false,sceneWaterRunning:true,sceneLightsOn:false} : {}),
    ...(isEnvironmentModel(kind) ? {processRunning:false,sceneWaterRunning:true,sceneLightsOn:true} : {}),
    ...(kind === 'park' ? { parkWaterRunning: true, parkLightsOn: false } : {}),
    ...(kind === 'chiller-plant' ? { processRunning: true, processSpeed: 1, flowReverse: false, part: 'plant' as const } : {}) }
}
export function parseModelSettings(input: unknown): ModelSettings {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new Error('3D 模型配置格式不正确')
  const source = input as Record<string, unknown>
  if (!modelKinds.includes(source.kind as ModelKind)) throw new Error('不支持的 3D 模型类型')
  const result = createModelSettings(source.kind as ModelKind)
  if (source.view !== undefined && !['perspective', 'front', 'top'].includes(String(source.view)))
    throw new Error('3D 模型视角不支持')
  if (source.view) result.view = source.view as ModelSettings['view']
  for (const key of ['autoRotate', 'showGrid'] as const)
    if (typeof source[key] === 'boolean') result[key] = source[key]
  for (const key of ['processRunning', 'flowReverse', 'parkWaterRunning', 'parkLightsOn', 'sceneWaterRunning', 'sceneLightsOn', 'smartParkDashboard'] as const)
    if (typeof source[key] === 'boolean') result[key] = source[key]
  if (source.processSpeed !== undefined) {
    if (typeof source.processSpeed !== 'number' || !Number.isFinite(source.processSpeed) || source.processSpeed < .1 || source.processSpeed > 3)
      throw new Error('冷站运行速度应为 0.1–3')
    result.processSpeed = source.processSpeed
  }
  if (source.part !== undefined) {
    if (!chillerParts.some(part => part.value === source.part)) throw new Error('不支持的冷站部件')
    result.part = source.part as ChillerPart
  }
  return result
}
