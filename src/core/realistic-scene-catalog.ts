import { environmentKindsById, isEnvironmentModel } from './environment-catalog'
export const realisticModelKinds = ['realistic-park','realistic-campus','realistic-building','realistic-ahu','realistic-water-pump','realistic-electrical','realistic-parking','realistic-data-center','realistic-fire-pump'] as const
export type RealisticModelKind = typeof realisticModelKinds[number]
// Keep the original models and their identifiers for saved projects and the 3D model library.
export const legacySceneModels = [
  { id:'software_park',kind:'realistic-park',name:'软件园区总览',description:'四栋研发办公楼、玻璃展厅、中央水景与园区道路' },
  { id:'smart_campus',kind:'realistic-campus',name:'智慧校园总览',description:'教学楼、图书馆、体育场与校园步行空间' },
  { id:'building_bms',kind:'realistic-building',name:'办公楼楼控剖面',description:'五层办公剖面、楼梯核心筒与底层设备间' },
  { id:'chiller_plant',kind:'chiller-plant',name:'中央空调冷站',description:'三台冷水机组、循环泵、集分水管与控制柜' },
  { id:'ahu_fresh_air',kind:'realistic-ahu',name:'空调新风机房',description:'双机组、独立叶轮、过滤段与送回风管' },
  { id:'water_pump_room',kind:'realistic-water-pump',name:'给排水泵房',description:'不锈钢组合水箱、三泵并联与供回水管路' },
  { id:'electrical_distribution',kind:'realistic-electrical',name:'变配电室',description:'干式变压器、成排开关柜与顶部电缆桥架' },
  { id:'underground_parking',kind:'realistic-parking',name:'地下停车场',description:'停车分区、结构柱、充电桩与入口坡道' },
  { id:'data_center',kind:'realistic-data-center',name:'数据中心机房',description:'双列服务器机柜、精密空调与顶部走线架' },
  { id:'fire_pump_room',kind:'realistic-fire-pump',name:'消防泵房',description:'两台主消防泵、稳压泵、消防水箱与红色管网' },
] as const
export const realisticScenes = legacySceneModels.map(scene=>({...scene,kind:environmentKindsById[scene.id]!,description:scene.id==='building_bms'?'五层科技办公空间、玻璃电梯、屋顶风机与楼控机房':scene.id==='electrical_distribution'?'高低压柜、干式变压器、通断电状态与线路流光':scene.description}))
export const isRealisticModel = (kind: string) => isEnvironmentModel(kind) || kind === 'chiller-plant' || (realisticModelKinds as readonly string[]).includes(kind)
export const realisticSceneCapabilities = (kind: string) => ({
  water:kind==='realistic-park'||kind==='environment-park',
  process:['realistic-building','realistic-ahu','realistic-water-pump','realistic-fire-pump','realistic-data-center','chiller-plant','environment-building','environment-ahu','environment-water-pump','environment-fire-pump','environment-data-center','environment-chiller','environment-park','environment-campus','environment-parking','environment-electrical'].includes(kind),
})
