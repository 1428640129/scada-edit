import type { Meta2d, Pen } from '@meta2d/core'
import type { SymbolDefinition } from './symbols'

export interface DeviceGroup {
  key: string
  label: string
  keywords: string
}
export const deviceGroups: DeviceGroup[] = [
  { key: 'pump', label: '泵设备', keywords: 'pump 水泵 循环泵 离心泵' },
  { key: 'valve', label: '阀门', keywords: 'valve 阀门符号' },
  { key: 'tank', label: '容器与水箱', keywords: 'container water tank 储罐 水位' },
  { key: 'fan', label: '风机', keywords: 'blower fan 鼓风机 排风' },
  { key: 'hvac', label: '暖通空调', keywords: 'HVAC 制冷 冷却 冷水机组 空调' },
  { key: 'heating', label: '锅炉与加热', keywords: 'boiler heating 采暖 热交换' },
  { key: 'meter', label: '仪表与传感器', keywords: 'meter flow 温度 压力 流量计' },
  { key: 'pipe', label: '管道与过滤', keywords: 'pipe filter 净水 污水处理' },
  { key: 'power', label: '电源与配电', keywords: 'power 电气 配电柜 变压器 变电站' },
  { key: 'renewable', label: '光伏与风电', keywords: 'solar wind 新能源 光伏系统 风力发电' },
  { key: 'storage', label: '储能', keywords: 'battery 电池 储能柜' },
  { key: 'network', label: '网络设备', keywords: 'network server IoT 物联网 服务器 网关 路由器' },
  { key: 'building', label: '楼宇设备', keywords: 'building city 楼宇 城市 建筑 照明' },
  { key: 'safety', label: '消防安全', keywords: 'safety 消防 报警 消火栓' },
]

interface DeviceDrawing {
  key: string
  label: string
  group: string
  width: number
  height: number
  path: string
}
// 原创 100 × 100 归一化矢量路径；缩略图与画布复用同一份几何数据。
export const deviceDrawings: DeviceDrawing[] = [
  {
    key: 'pump',
    label: '离心泵',
    group: 'pump',
    width: 110,
    height: 100,
    path: 'M77 46A29 29 0 1 1 19 46A29 29 0 1 1 77 46Z M40 28L64 46L40 64Z M48 17V8H92V26H70 M29 69L20 88H76L66 69 M13 94H84',
  },
  {
    key: 'vertical-pump',
    label: '立式泵',
    group: 'pump',
    width: 80,
    height: 140,
    path: 'M30 6H70V35H30Z M38 12V29 M50 12V29 M62 12V29 M37 35V44H63V35 M27 44H73V79H27Z M27 53H73 M27 68H73 M27 55H10V69H27 M73 48H90V62H73 M37 79V91 M63 79V91 M21 91H79V97H21Z',
  },
  {
    key: 'gate-valve',
    label: '手动阀',
    group: 'valve',
    width: 120,
    height: 90,
    path: 'M10 35L90 85V35L10 85Z M50 60V14 M29 14H71 M6 30V90 M94 30V90',
  },
  {
    key: 'control-valve',
    label: '电动阀',
    group: 'valve',
    width: 120,
    height: 110,
    path: 'M10 50L90 92V50L10 92Z M50 71V34 M28 8H72V34H28Z M37 26V16L50 26L63 16V26 M6 46V96 M94 46V96',
  },
  {
    key: 'cylinder-tank',
    label: '立式储罐',
    group: 'tank',
    width: 110,
    height: 150,
    path: 'M15 16C15 1 85 1 85 16V83C85 98 15 98 15 83Z M15 16C15 31 85 31 85 16 M15 76C15 91 85 91 85 76 M24 90V98 M76 90V98',
  },
  {
    key: 'water-tank',
    label: '水箱',
    group: 'tank',
    width: 150,
    height: 110,
    path: 'M8 18H92V89H8Z M8 33H92 M12 59C25 47 37 71 50 59S75 47 88 59 M23 89V97 M77 89V97 M65 18V6H87 M14 41V50 M14 66V75',
  },
  {
    key: 'axial-fan',
    label: '轴流风机',
    group: 'fan',
    width: 110,
    height: 110,
    path: 'M50 5A45 45 0 1 1 50 95A45 45 0 1 1 50 5Z M50 42C26 43 20 16 39 14C57 13 58 29 50 42 M58 50C57 26 84 20 86 39C87 57 71 58 58 50 M50 58C74 57 80 84 61 86C43 87 42 71 50 58 M42 50C43 74 16 80 14 61C13 43 29 42 42 50 M50 42A8 8 0 1 1 50 58A8 8 0 1 1 50 42Z',
  },
  {
    key: 'blower',
    label: '鼓风机',
    group: 'fan',
    width: 130,
    height: 100,
    path: 'M74 57C74 86 17 91 14 54C11 23 34 10 58 16L90 16V39H61 M46 36A17 17 0 1 1 46 70A17 17 0 1 1 46 36Z M46 53L55 45 M26 81L20 94H77L66 78 M90 12V43',
  },
  {
    key: 'chiller',
    label: '冷水机组',
    group: 'hvac',
    width: 170,
    height: 100,
    path: 'M6 28H94V86H6Z M6 48H94 M18 12H39V28H18Z M61 12H82V28H61Z M16 59H29V77H16Z M38 59H51V77H38Z M60 59H84 M60 68H84 M60 77H84 M16 86V95 M84 86V95',
  },
  {
    key: 'air-conditioner',
    label: '空调机组',
    group: 'hvac',
    width: 170,
    height: 100,
    path: 'M7 12H93V66H7Z M15 22H84 M69 35H83 M16 48H84V66 M16 57H84 M25 74V88 M50 74V96 M75 74V88',
  },
  {
    key: 'boiler',
    label: '锅炉',
    group: 'heating',
    width: 120,
    height: 140,
    path: 'M19 24Q50 9 81 24V86H19Z M61 18V5H76V21 M31 31H69V41H31Z M50 48C61 61 70 65 62 77C56 86 40 81 37 73C33 64 45 61 50 48Z M25 86V97 M75 86V97 M19 46H6 M81 46H94',
  },
  {
    key: 'heat-exchanger',
    label: '换热器',
    group: 'heating',
    width: 160,
    height: 90,
    path: 'M20 16H80Q94 16 94 50Q94 84 80 84H20Q6 84 6 50Q6 16 20 16Z M23 16V84 M77 16V84 M23 33H70V45H30V57H70V69H23 M9 33H1 M91 69H99 M30 16V3 M70 84V97',
  },
  {
    key: 'pressure-meter',
    label: '压力表',
    group: 'meter',
    width: 90,
    height: 110,
    path: 'M50 7A35 35 0 1 1 50 77A35 35 0 1 1 50 7Z M44 77V94H56V77 M34 94H66 M50 17V23 M26 28L31 32 M74 28L69 32 M21 48H28 M79 48H72 M50 48L68 30 M50 44A4 4 0 1 1 50 52A4 4 0 1 1 50 44Z',
  },
  {
    key: 'thermometer',
    label: '温度计',
    group: 'meter',
    width: 65,
    height: 150,
    path: 'M39 65V16A11 11 0 0 1 61 16V65A20 20 0 1 1 39 65Z M50 31V77 M50 73A8 8 0 1 1 50 89A8 8 0 1 1 50 73Z M70 23H85 M70 37H80 M70 51H85 M70 65H80',
  },
  {
    key: 'flow-meter',
    label: '流量计',
    group: 'meter',
    width: 140,
    height: 100,
    path: 'M28 8H72V39H28Z M36 16H64V30H36Z M50 39V53 M9 54H91V82H9Z M9 49V88 M91 49V88 M32 68H69 M59 59L70 68L59 77',
  },
  {
    key: 'pipe-elbow',
    label: '管道弯头',
    group: 'pipe',
    width: 110,
    height: 110,
    path: 'M15 6H40V41Q40 61 62 61H94V86H62Q15 86 15 41Z M10 6H45 M94 56V91 M27 14V40Q27 74 64 74H85',
  },
  {
    key: 'filter',
    label: '过滤器',
    group: 'pipe',
    width: 120,
    height: 100,
    path: 'M25 19H75V82H25Z M25 34H7V62H25 M75 34H93V62H75 M34 27L66 73 M34 42L56 73 M44 27L66 57 M66 27L34 73 M66 42L44 73 M56 27L34 57',
  },
  {
    key: 'cabinet',
    label: '配电柜',
    group: 'power',
    width: 95,
    height: 150,
    path: 'M16 5H84V95H16Z M24 13H76V42H24Z M33 23H43V33H33Z M57 23H67V33H57Z M24 51H76V86H24Z M63 61V71 M30 58H49 M30 66H49 M30 74H49',
  },
  {
    key: 'transformer',
    label: '变压器',
    group: 'power',
    width: 150,
    height: 120,
    path: 'M18 35H82V81H18Z M27 35V81 M38 35V81 M49 35V81 M60 35V81 M71 35V81 M26 35V15 M50 35V10 M74 35V15 M19 20H33 M43 15H57 M67 20H81 M19 27H33 M43 22H57 M67 27H81 M13 81H87V88H13Z M25 88V96 M75 88V96',
  },
  {
    key: 'ups',
    label: 'UPS 电源',
    group: 'power',
    width: 100,
    height: 135,
    path: 'M16 7H84V94H16Z M27 18H73V39H27Z M39 28H62 M56 47L36 70H51L44 84L66 61H52Z M22 45H29',
  },
  {
    key: 'solar-panel',
    label: '光伏板',
    group: 'renewable',
    width: 150,
    height: 105,
    path: 'M19 12H81L94 68H6Z M16 31H85 M11 49H89 M39 12L35 68 M61 12L65 68 M39 68L34 89 M61 68L66 89 M22 91H78',
  },
  {
    key: 'wind-turbine',
    label: '风力发电机',
    group: 'renewable',
    width: 120,
    height: 150,
    path: 'M46 45L41 96H59L54 45 M50 37L44 7Q49 0 54 7L55 34 M57 41L86 48Q93 55 85 59L58 47 M45 46L23 67Q14 68 16 60L40 42 M50 34A7 7 0 1 1 50 48A7 7 0 1 1 50 34Z M29 97H71',
  },
  {
    key: 'battery',
    label: '蓄电池',
    group: 'storage',
    width: 140,
    height: 100,
    path: 'M11 24H89V89H11Z M23 24V13H36V24 M65 24V13H78V24 M24 43H42 M33 34V52 M62 43H79 M54 50L37 70H50L46 82L66 61H53Z',
  },
  {
    key: 'storage-cabinet',
    label: '储能柜',
    group: 'storage',
    width: 100,
    height: 150,
    path: 'M14 4H86V96H14Z M24 14H76V34H24Z M24 42H76V62H24Z M24 70H76V90H24Z M34 24H48 M57 24H66 M34 52H48 M57 52H66 M34 80H48 M57 80H66',
  },
  {
    key: 'server',
    label: '服务器',
    group: 'network',
    width: 110,
    height: 150,
    path: 'M15 5H85V95H15Z M22 15H78V33H22Z M22 41H78V59H22Z M22 67H78V85H22Z M30 24H51 M63 24H70 M30 50H51 M63 50H70 M30 76H51 M63 76H70',
  },
  {
    key: 'gateway',
    label: '物联网网关',
    group: 'network',
    width: 135,
    height: 100,
    path: 'M9 48H91V84H9Z M21 48V17 M79 48V17 M15 15Q50 -3 85 15 M28 26Q50 14 72 26 M39 37Q50 31 61 37 M21 64H29 M39 64H47 M59 59H80V74H59Z',
  },
  {
    key: 'network-switch',
    label: '交换机',
    group: 'network',
    width: 170,
    height: 85,
    path: 'M7 28H93V76H7Z M15 49H29V66H15Z M35 49H49V66H35Z M55 49H69V66H55Z M75 49H85V66H75Z M16 38H24 M33 38H41 M50 38H58 M67 38H75',
  },
  {
    key: 'building',
    label: '楼宇',
    group: 'building',
    width: 110,
    height: 150,
    path: 'M18 8H82V95H18Z M30 20H42V32H30Z M58 20H70V32H58Z M30 43H42V55H30Z M58 43H70V55H58Z M30 66H42V78H30Z M58 66H70V78H58Z M45 95V83H55V95 M8 95H92',
  },
  {
    key: 'lamp',
    label: '照明灯',
    group: 'building',
    width: 85,
    height: 120,
    path: 'M33 64C33 51 21 46 21 31A29 29 0 0 1 79 31C79 46 67 51 67 64Z M33 71H67 M35 80H65 M41 89H59 M43 63V47L36 38 M57 63V47L64 38',
  },
  {
    key: 'hydrant',
    label: '消火栓',
    group: 'safety',
    width: 100,
    height: 130,
    path: 'M30 29Q30 7 50 7Q70 7 70 29Z M26 29H74V38H26Z M33 38V84H67V38 M33 48H10V65H33 M67 48H90V65H67 M27 84H73V95H27Z M43 54H57V67H43Z',
  },
  {
    key: 'alarm',
    label: '声光报警器',
    group: 'safety',
    width: 100,
    height: 110,
    path: 'M25 55V30A25 25 0 0 1 75 30V55 M17 55H83V70H17Z M27 70V89H73V70 M37 77H63 M37 83H63 M5 19L15 25 M95 19L85 25 M50 1V6 M7 45H16 M84 45H93',
  },
]

export const deviceSymbols: SymbolDefinition[] = deviceDrawings.map((item) => ({
  key: 'device-' + item.key,
  label: item.label,
  group: deviceGroups.find((g) => g.key === item.group)!.label,
  category: '设备',
  icon: 'box',
  pen: {
    name: 'studioDevice_' + item.key,
    width: item.width,
    height: item.height,
    color: '#7899c7',
    lineWidth: 2,
    background: '',
  },
}))

export function registerDeviceSymbols(editor: Meta2d) {
  // 只从内置路径注册，不执行项目文件传入的绘制代码。
  const paths = deviceDrawings.map((item) => ({ item, path: new Path2D(item.path) }))
  editor.register(
    Object.fromEntries(
      paths.map(({ item, path }) => [
        'studioDevice_' + item.key,
        (pen: Pen) => {
          const { x = 0, y = 0, width = 0, height = 0 } = pen.calculative!.worldRect!
          const result = new Path2D()
          result.addPath(path, new DOMMatrix([width / 100, 0, 0, height / 100, x, y]))
          return result
        },
      ]),
    ),
  )
}
