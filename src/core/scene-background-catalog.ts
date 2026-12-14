export const sceneBackgroundSize = { width: 1920, height: 1080 } as const
export const sceneBackgroundAssetVersion = 'v3'

export const sceneBackgrounds = [
  { id: 'software_park', name: '软件园区总览', category: '园区校园', description: '研发楼、创新中心与园区道路，支持水景动态与灯光开关' },
  { id: 'smart_campus', name: '智慧校园总览', category: '园区校园', description: '教学楼、图书馆、宿舍、操场与校内道路' },
  { id: 'building_bms', name: '办公楼楼控剖面', category: '楼宇楼控', description: '办公楼分层剖面、设备核心筒及屋顶设备区' },
  { id: 'chiller_plant', name: '中央空调冷站', category: '暖通系统', description: '冷水机组、水泵、集分水管与机房通道' },
  { id: 'ahu_fresh_air', name: '空调新风机房', category: '暖通系统', description: '新风机组、风管与检修通道，支持风机启停' },
  { id: 'water_pump_room', name: '给排水泵房', category: '机电工程', description: '水箱、增压泵组、供水管路与集水设施' },
  { id: 'electrical_distribution', name: '变配电室', category: '机电工程', description: '变压器、配电柜、低压柜与电缆通道' },
  { id: 'underground_parking', name: '地下停车场', category: '机电工程', description: '停车位、立柱、入口坡道与充电区域' },
  { id: 'data_center', name: '数据中心机房', category: '机电工程', description: '服务器机柜、空调列间、UPS与机房通道' },
  { id: 'fire_pump_room', name: '消防泵房', category: '机电工程', description: '消防泵、稳压泵、储水设施与消防供水管路' },
] as const

export type SceneBackground = (typeof sceneBackgrounds)[number]
export type SceneBackgroundId = SceneBackground['id']

export function findSceneBackground(id: unknown): SceneBackground | undefined {
  return sceneBackgrounds.find(scene => scene.id === id)
}

/** Resolve bundled images against the current editor/publish deployment, never an old editor host. */
export function sceneBackgroundSource(scene: SceneBackground, thumbnail = false) {
  const base = import.meta.env?.BASE_URL ?? '/'
  return `${base}scene-backgrounds/${sceneBackgroundAssetVersion}/${thumbnail ? 'thumbnails/' : ''}${scene.id}.jpg`
}
