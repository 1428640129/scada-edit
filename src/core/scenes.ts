import { blankData } from './demo'
import { normalizeSettings } from './page-settings'
import { uid, type StudioPage, type StudioPen } from './types'
import { createWidget, type WidgetConfig } from './widgets'
import { createModelSettings, type ModelKind } from './model-catalog'

type SceneKind = Extract<ModelKind, 'building' | 'factory' | 'campus' | 'hvac'>
export type SceneLayoutKind = 'overview' | 'focus' | 'panorama' | 'process'

export const sceneLayoutOptions: {
  id: SceneLayoutKind
  name: string
  description: string
}[] = [
  {
    id: 'overview',
    name: '横向总览',
    description: '指标横向展开，模型与趋势并列，设备表全宽展示',
  },
  {
    id: 'focus',
    name: '中心聚焦',
    description: '三维模型居中，指标与运行信息分列两侧',
  },
  {
    id: 'panorama',
    name: '全景分析',
    description: '三维全景占据上方，下方集中展示分析图表',
  },
  {
    id: 'process',
    name: '工艺监控',
    description: '工艺模型与实时趋势并列，底部汇总运行诊断',
  },
]

export interface SceneTemplate {
  id: SceneKind
  name: string
  description: string
  color: string
  metrics: { title: string; value: number; unit: string; hint: string }[]
  chartTitle: string
  series: { name: string; values: number[] }[]
  gauge: { title: string; value: number; unit: string }
  load: { title: string; categories: string[]; values: number[] }
  distribution: { title: string; items: { name: string; value: number }[] }
  alerts: { label: string; value: string }[]
  devices: { name: string; status: string; area: string }[]
}

type ScenePanelKey =
  | 'primaryMetrics'
  | 'secondaryMetrics'
  | 'gauge'
  | 'trend'
  | 'load'
  | 'model'
  | 'distribution'
  | 'table'
  | 'alerts'

type SceneRect = readonly [x: number, y: number, width: number, height: number]
type SceneLayout = Record<ScenePanelKey, SceneRect>

const sceneLayouts: Record<SceneLayoutKind, SceneLayout> = {
  overview: {
    primaryMetrics: [40, 124, 510, 210],
    gauge: [562, 124, 280, 210],
    secondaryMetrics: [854, 124, 510, 210],
    distribution: [1376, 124, 504, 210],
    model: [40, 346, 930, 422],
    trend: [982, 346, 898, 210],
    load: [982, 568, 430, 200],
    alerts: [1424, 568, 456, 200],
    table: [40, 780, 1840, 260],
  },
  focus: {
    primaryMetrics: [40, 124, 423, 284],
    gauge: [40, 440, 423, 284],
    secondaryMetrics: [40, 756, 423, 284],
    trend: [518, 124, 571, 284],
    load: [1101, 124, 300, 284],
    model: [518, 440, 883, 600],
    distribution: [1457, 124, 423, 284],
    table: [1457, 440, 423, 284],
    alerts: [1457, 756, 423, 284],
  },
  panorama: {
    model: [40, 124, 1120, 540],
    primaryMetrics: [1172, 124, 340, 260],
    secondaryMetrics: [1524, 124, 356, 260],
    gauge: [1172, 396, 340, 268],
    alerts: [1524, 396, 356, 268],
    trend: [40, 676, 720, 364],
    distribution: [772, 676, 388, 364],
    load: [1172, 676, 340, 364],
    table: [1524, 676, 356, 364],
  },
  process: {
    model: [40, 124, 900, 560],
    trend: [952, 124, 580, 270],
    load: [1544, 124, 336, 270],
    primaryMetrics: [952, 406, 440, 278],
    secondaryMetrics: [1404, 406, 476, 278],
    gauge: [40, 696, 300, 344],
    distribution: [352, 696, 360, 344],
    table: [724, 696, 600, 344],
    alerts: [1336, 696, 544, 344],
  },
}

const metricPanelTitles: Record<SceneKind, readonly [string, string]> = {
  building: ['楼宇运行概况', '能效与风险'],
  factory: ['产线核心指标', '质量与能耗'],
  campus: ['校园运行概况', '环境与服务'],
  hvac: ['冷站实时参数', '能效与负载'],
}

export const sceneTemplates: SceneTemplate[] = [
  {
    id: 'building',
    name: '智慧楼控',
    description: '楼宇总览、能耗趋势与设备运行状态',
    color: '#38bdf8',
    metrics: [
      { title: '在线设备', value: 126, unit: '台', hint: '在线率 98.4%' },
      { title: '今日用电', value: 864, unit: 'kWh', hint: '较昨日 -6.2%' },
      { title: '室内温度', value: 24.6, unit: '°C', hint: '舒适区间' },
      { title: '今日碳排', value: 0.62, unit: 'tCO₂', hint: '目标内运行' },
      { title: '综合负荷', value: 73, unit: '%', hint: '峰值 81%' },
      { title: '待处理告警', value: 2, unit: '条', hint: '1 条中等级' },
    ],
    chartTitle: '楼宇用能趋势',
    series: [
      { name: '照明', values: [32, 45, 61, 72, 68, 54] },
      { name: '空调', values: [48, 58, 82, 96, 88, 75] },
    ],
    gauge: { title: '环境舒适度', value: 93.8, unit: '%' },
    load: {
      title: '区域实时负荷',
      categories: ['办公区', '商业区', '公共区', '机房', '停车场'],
      values: [78, 66, 54, 82, 31],
    },
    distribution: {
      title: '建筑能耗构成',
      items: [
        { name: '空调', value: 46 },
        { name: '照明', value: 24 },
        { name: '动力', value: 18 },
        { name: '其他', value: 12 },
      ],
    },
    alerts: [
      { label: 'B2 新风机组压差偏高', value: '10:42' },
      { label: '3F 公共区照明离线', value: '09:36' },
      { label: '冷站群控策略已自动优化', value: '08:15' },
      { label: '今日需量预测低于限值', value: '正常' },
    ],
    devices: [
      { name: '办公区空调', status: '运行', area: 'A 座' },
      { name: '公共区照明', status: '运行', area: '裙房' },
      { name: '给水泵组', status: '运行', area: 'B1' },
      { name: '新风机组', status: '告警', area: 'B2' },
      { name: '电梯群控', status: '待机', area: '核心筒' },
    ],
  },
  {
    id: 'factory',
    name: '智慧工厂',
    description: '工厂总览、产线统计与设备状态',
    color: '#2dd4bf',
    metrics: [
      { title: '在线设备', value: 86, unit: '台', hint: '在线率 97.7%' },
      { title: '今日产量', value: 3280, unit: '件', hint: '计划完成 82%' },
      { title: '设备利用率', value: 92.5, unit: '%', hint: '较昨日 +1.8%' },
      { title: '一次良品率', value: 98.7, unit: '%', hint: '高于目标 0.7%' },
      { title: '单位能耗', value: 1.26, unit: 'kWh', hint: '较基准 -4.1%' },
      { title: '待检工单', value: 6, unit: '单', hint: '2 单优先处理' },
    ],
    chartTitle: '产线产量趋势',
    series: [
      { name: '产线 A', values: [320, 450, 580, 620, 690, 620] },
      { name: '产线 B', values: [290, 410, 520, 650, 630, 600] },
    ],
    gauge: { title: '综合设备效率 OEE', value: 88.6, unit: '%' },
    load: {
      title: '产线实时负载',
      categories: ['冲压', '焊装', '涂装', '总装', '仓储'],
      values: [86, 79, 73, 92, 68],
    },
    distribution: {
      title: '生产能耗构成',
      items: [
        { name: '生产设备', value: 58 },
        { name: '空压系统', value: 19 },
        { name: '暖通', value: 14 },
        { name: '照明', value: 9 },
      ],
    },
    alerts: [
      { label: '焊装机器人 07 温升偏高', value: '10:26' },
      { label: '空压机组压力波动', value: '09:58' },
      { label: '总装节拍已恢复目标值', value: '09:21' },
      { label: '仓储输送线无阻塞', value: '正常' },
    ],
    devices: [
      { name: '装配产线 A', status: '运行', area: '1 号车间' },
      { name: '装配产线 B', status: '运行', area: '1 号车间' },
      { name: '空压机组', status: '关注', area: '动力站' },
      { name: '仓储输送线', status: '运行', area: '立体库' },
      { name: '涂装循环泵', status: '待机', area: '2 号车间' },
    ],
  },
  {
    id: 'campus',
    name: '智慧校园',
    description: '校园建筑、用能概况与设施运行',
    color: '#60a5fa',
    metrics: [
      { title: '在用教室', value: 68, unit: '间', hint: '利用率 78%' },
      { title: '在线设施', value: 215, unit: '台', hint: '在线率 99.1%' },
      { title: '今日用水', value: 156, unit: 'm³', hint: '较昨日 -3.6%' },
      { title: '环境温度', value: 25.2, unit: '°C', hint: '空气质量优' },
      { title: '今日用电', value: 4.86, unit: 'MWh', hint: '峰谷比 1.42' },
      { title: '未闭环工单', value: 3, unit: '单', hint: '均在时限内' },
    ],
    chartTitle: '校园用能趋势',
    series: [
      { name: '教学区', values: [38, 65, 78, 83, 74, 56] },
      { name: '生活区', values: [52, 46, 55, 62, 85, 91] },
    ],
    gauge: { title: '环境舒适度', value: 91.2, unit: '%' },
    load: {
      title: '重点建筑负荷',
      categories: ['教学楼', '图书馆', '实验楼', '体育馆', '宿舍'],
      values: [72, 61, 84, 53, 76],
    },
    distribution: {
      title: '校园能耗构成',
      items: [
        { name: '教学', value: 32 },
        { name: '实验', value: 27 },
        { name: '生活', value: 25 },
        { name: '公共', value: 16 },
      ],
    },
    alerts: [
      { label: '实验楼配电回路负载偏高', value: '10:31' },
      { label: '图书馆 CO₂ 浓度接近阈值', value: '09:47' },
      { label: '体育馆空调已转节能模式', value: '09:10' },
      { label: '生活区供水压力稳定', value: '正常' },
    ],
    devices: [
      { name: '教学楼新风', status: '运行', area: '教学区' },
      { name: '图书馆照明', status: '运行', area: '公共区' },
      { name: '宿舍给水泵', status: '运行', area: '生活区' },
      { name: '体育馆空调', status: '节能', area: '体育区' },
      { name: '实验楼配电', status: '关注', area: '实验区' },
    ],
  },
  {
    id: 'hvac',
    name: '暖通系统',
    description: '冷站总览、供回水趋势与机组监控',
    color: '#22d3ee',
    metrics: [
      { title: '运行机组', value: 3, unit: '台', hint: '总装机 4 台' },
      { title: '供水温度', value: 7.2, unit: '°C', hint: '设定值 7.0°C' },
      { title: '回水温度', value: 12.6, unit: '°C', hint: '温差 5.4°C' },
      { title: '系统能效', value: 4.8, unit: 'COP', hint: '较基准 +6.7%' },
      { title: '冷冻水流量', value: 682, unit: 'm³/h', hint: '设计流量 76%' },
      { title: '当前负载', value: 78, unit: '%', hint: '预测峰值 84%' },
    ],
    chartTitle: '供回水温度趋势',
    series: [
      { name: '供水温度', values: [7.3, 7.1, 7.2, 7.4, 7.2, 7.2] },
      { name: '回水温度', values: [12.1, 12.6, 12.8, 12.4, 12.7, 12.6] },
    ],
    gauge: { title: '冷站综合负载率', value: 78, unit: '%' },
    load: {
      title: '关键设备负载率',
      categories: ['1#机组', '2#机组', '3#机组', '冷冻泵', '冷却泵'],
      values: [82, 76, 68, 71, 64],
    },
    distribution: {
      title: '冷站能耗构成',
      items: [
        { name: '冷水机组', value: 55 },
        { name: '冷冻泵', value: 18 },
        { name: '冷却泵', value: 16 },
        { name: '冷却塔', value: 11 },
      ],
    },
    alerts: [
      { label: '1#冷却塔变频器频率偏高', value: '10:42' },
      { label: '3#机组已切换待机状态', value: '09:18' },
      { label: '群控策略完成负荷重分配', value: '08:56' },
      { label: '供回水温差运行稳定', value: '正常' },
    ],
    devices: [
      { name: '冷水机组 1', status: '运行', area: '冷站 A' },
      { name: '冷水机组 2', status: '运行', area: '冷站 A' },
      { name: '冷水机组 3', status: '待机', area: '冷站 B' },
      { name: '冷冻循环泵', status: '运行', area: '泵组区' },
      { name: '冷却循环泵', status: '运行', area: '泵组区' },
    ],
  },
]
export function createScenePage(
  template: SceneTemplate,
  theme: 'light' | 'dark',
  layoutKind: SceneLayoutKind = 'focus',
): StudioPage {
  const dark = theme === 'dark'
  const settings = normalizeSettings({
    width: 1920,
    height: 1080,
    theme,
    followAppearance: true,
  })
  const pens: StudioPen[] = []

  function widget(config: WidgetConfig, x: number, y: number, width: number, height: number) {
    config.theme = 'canvas'
    pens.push({
      id: uid(),
      name: 'studioWidget',
      label: config.title,
      x,
      y,
      width,
      height,
      fontSize: 20,
      lineWidth: 0,
      text: '',
      disableInput: true,
      widget: config,
    })
  }

  pens.push({
    id: uid(),
    name: 'rectangle',
    label: '标题标记',
    x: 40,
    y: 30,
    width: 5,
    height: 56,
    color: template.color,
    background: template.color,
  })
  pens.push({
    id: uid(),
    name: 'text',
    label: '场景标题',
    text: template.name + ' · 数字孪生运行中心',
    x: 60,
    y: 24,
    width: 920,
    height: 42,
    fontSize: 30,
    fontWeight: '600',
    textAlign: 'left',
    textColor: dark ? '#e6f4ff' : '#17324d',
  })
  pens.push({
    id: uid(),
    name: 'text',
    label: '场景副标题',
    text: template.description,
    x: 60,
    y: 66,
    width: 920,
    height: 24,
    fontSize: 15,
    textAlign: 'left',
    textColor: dark ? '#7894ad' : '#647d93',
  })
  pens.push({
    id: uid(),
    name: 'text',
    label: '系统状态',
    text: '系统在线  ·  数据更新时间 10:42:18',
    x: 1280,
    y: 42,
    width: 600,
    height: 28,
    fontSize: 16,
    textAlign: 'right',
    textColor: dark ? '#5eead4' : '#0f9f8a',
  })
  pens.push({
    id: uid(),
    name: 'rectangle',
    label: '标题分隔线',
    x: 40,
    y: 104,
    width: 1840,
    height: 2,
    color: dark ? '#17405a' : '#b8d7e6',
    background: dark ? '#17405a' : '#b8d7e6',
  })

  const layout = sceneLayouts[layoutKind]
  const place = (config: WidgetConfig, panel: ScenePanelKey) => {
    const [x, y, width, height] = layout[panel]
    widget(config, x, y, width, height)
  }

  const metricOptions = (metrics: SceneTemplate['metrics']) =>
    metrics.map((metric) => ({
      label: metric.title,
      value: `${metric.value} ${metric.unit}`,
    }))

  const [primaryTitle, secondaryTitle] = metricPanelTitles[template.id]
  const primaryMetrics = createWidget('list', primaryTitle)
  primaryMetrics.color = template.color
  primaryMetrics.options = metricOptions(template.metrics.slice(0, 3))
  place(primaryMetrics, 'primaryMetrics')

  const gauge = createWidget('chart', template.gauge.title, 'progress-gauge')
  gauge.color = template.color
  gauge.value = template.gauge.value
  gauge.unit = template.gauge.unit
  place(gauge, 'gauge')

  const secondaryMetrics = createWidget('list', secondaryTitle)
  secondaryMetrics.color = template.color
  secondaryMetrics.options = metricOptions(template.metrics.slice(3))
  place(secondaryMetrics, 'secondaryMetrics')

  const trend = createWidget('chart', template.chartTitle, 'multi-line')
  trend.color = template.color
  trend.chartData.categories = ['08:00', '10:00', '12:00', '14:00', '16:00', '18:00']
  trend.chartData.series = structuredClone(template.series)
  place(trend, 'trend')

  const load = createWidget('chart', template.load.title, 'gradient-bar')
  load.color = template.color
  load.chartData.categories = structuredClone(template.load.categories)
  load.chartData.series = [{ name: '负载率', values: structuredClone(template.load.values) }]
  place(load, 'load')

  place(
    {
      ...createWidget('model3d', template.name + '三维孪生'),
      color: template.color,
      model: createModelSettings(template.id),
    },
    'model',
  )

  const distribution = createWidget('chart', template.distribution.title, 'donut')
  distribution.color = template.color
  distribution.chartData.categories = template.distribution.items.map((item) => item.name)
  distribution.chartData.series = [
    { name: '占比', values: template.distribution.items.map((item) => item.value) },
  ]
  place(distribution, 'distribution')

  const table = createWidget('table', '设备运行状态')
  table.color = template.color
  table.pageSize = 5
  table.columns = [
    { key: 'name', title: '设备' },
    { key: 'status', title: '状态' },
    { key: 'area', title: '区域' },
  ]
  table.rows = structuredClone(template.devices)
  place(table, 'table')

  const alerts = createWidget('list', '实时事件与告警')
  alerts.color = template.color
  alerts.options = structuredClone(template.alerts)
  place(alerts, 'alerts')

  return {
    id: uid(),
    name: `${template.name} · ${sceneLayoutOptions.find((option) => option.id === layoutKind)!.name}`,
    settings,
    data: {
      ...blankData(theme),
      width: 1920,
      height: 1080,
      background: dark ? '#07131f' : '#e8f1f7',
      grid: false,
      pens,
    },
  }
}
