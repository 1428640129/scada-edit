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
] as const
export type ModelKind = (typeof modelKinds)[number]
export interface ModelSettings {
  kind: ModelKind
  view: 'perspective' | 'front' | 'top'
  autoRotate: boolean
  showGrid: boolean
}
export const modelCatalog: {
  kind: ModelKind
  name: string
  category: string
  description: string
  color: string
}[] = [
  {
    kind: 'park',
    name: '智慧软件园',
    category: '建筑园区',
    description: '软件园实景模型、半透明科研楼与科技园区底座',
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
]
export function createModelSettings(kind: ModelKind = 'building'): ModelSettings {
  return { kind, view: 'perspective', autoRotate: false, showGrid: true }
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
  return result
}
