import { createMenuSettings, parseMenuSettings, type MenuSettings } from './menu'
import { createCardSettings, parseCardSettings, type CardSettings } from './card'
import { createChartSource, parseChartSource, type ChartSource } from './chart-source'
import { createVideoSettings, parseVideoSettings, type VideoSettings } from './video'
import type { SymbolDefinition } from './symbols'
import { parseTableColumn, parseTableCells, type TableColumn, type TableCell } from './table'
import { createModelSettings, parseModelSettings, type ModelSettings } from './model-catalog'

export const chartKinds = [
  'line',
  'smooth-line',
  'multi-line',
  'step-line',
  'area',
  'stacked-area',
  'bar',
  'grouped-bar',
  'stacked-bar',
  'gradient-bar',
  'horizontal-bar',
  'stacked-horizontal-bar',
  'pie',
  'donut',
  'rounded-donut',
  'rose',
  'scatter',
  'effect-scatter',
  'radar',
  'round-radar',
  'gauge',
  'progress-gauge',
  'graph',
  'sankey',
  'heatmap',
  'status-trend',
  'energy',
  'energy-table',
] as const
export type ChartKind = (typeof chartKinds)[number]
export const widgetKinds = [
  'menu',
  'video',
  'model3d',
  'input',
  'textarea',
  'password',
  'number',
  'select',
  'multiselect',
  'radio',
  'checkbox',
  'switch',
  'slider',
  'date',
  'datetime',
  'time',
  'color',
  'button',
  'card',
  'tabs',
  'table',
  'statistic',
  'progress',
  'list',
  'chart',
] as const
export type WidgetKind = (typeof widgetKinds)[number]
export interface Choice {
  label: string
  value: string
}
export interface ChartData {
  categories: string[]
  series: { name: string; values: (number | null)[] }[]
  points: number[][]
  nodes: { name: string }[]
  links: { source: string; target: string; value: number }[]
}
export interface WidgetConfig {
  kind: WidgetKind
  title: string
  theme: 'canvas' | 'light' | 'dark'
  value: string | number | boolean | string[]
  placeholder: string
  disabled: boolean
  color: string
  min: number
  max: number
  step: number
  options: Choice[]
  content: string
  tabs: { key: string; label: string; content: string }[]
  columns: TableColumn[]
  rows: Record<string, string | number | boolean>[]
  tableCells?: TableCell[]
  tablePointMode?: boolean
  tablePagination?: boolean
  striped: boolean
  pageSize: number
  unit: string
  chartKind: ChartKind
  chartSource?: ChartSource
  legend: boolean
  chartData: ChartData
  menu?: MenuSettings
  model?: ModelSettings
  video?: VideoSettings
  card?: CardSettings
}

export function createWidget(
  kind: WidgetKind,
  title: string,
  chartKind: ChartKind = 'line',
): WidgetConfig {
  return {
    kind,
    title,
    ...(kind === 'menu' ? { menu: createMenuSettings() } : {}),
    ...(kind === 'model3d' ? { model: createModelSettings() } : {}),
    ...(kind === 'video' ? { video: createVideoSettings() } : {}),
    ...(kind === 'card' ? { card: createCardSettings() } : {}),
    theme: 'canvas',
    value: ['number', 'slider', 'progress', 'statistic', 'chart'].includes(kind)
      ? 68
      : ['multiselect', 'checkbox'].includes(kind)
      ? ['a']
      : kind === 'switch'
      ? true
      : kind === 'color'
      ? '#4f86f7'
      : ['select', 'radio'].includes(kind)
      ? 'a'
      : '',
    placeholder: kind === 'datetime' ? '选择日期和时间' : '请输入内容',
    disabled: false,
    color: '#4f86f7',
    min: 0,
    max: 100,
    step: 1,
    options: [
      { label: '选项一', value: 'a' },
      { label: '选项二', value: 'b' },
      { label: '选项三', value: 'c' },
    ],
    content:
      kind === 'button'
        ? '已触发'
        : kind === 'card'
        ? ''
        : '在右侧配置标题和内容，预览时可操作组件。',
    tabs: [
      { key: 'overview', label: '概览', content: '这里显示概览内容。' },
      { key: 'details', label: '详情', content: '这里显示详细信息。' },
      { key: 'history', label: '历史', content: '这里显示历史记录。' },
    ],
    columns: [
      { key: 'name', title: '名称' },
      { key: 'value', title: '数值' },
      { key: 'status', title: '状态' },
    ],
    rows: [
      { name: '设备 A', value: 26.5, status: '正常' },
      { name: '设备 B', value: 31.2, status: '正常' },
      { name: '设备 C', value: 28.8, status: '待机' },
      { name: '设备 D', value: 22.6, status: '正常' },
      { name: '设备 E', value: 24.3, status: '正常' },
      { name: '设备 F', value: 29.1, status: '待机' },
    ],
    striped: true,
    pageSize: 5,
    unit: '%',
    chartKind,
    ...(kind === 'chart' ? { chartSource: createChartSource(chartKind === 'status-trend' ? 'status' : ['energy', 'energy-table'].includes(chartKind) ? 'energy' : 'static') } : {}),
    legend: true,
    chartData: {
      categories: ['一月', '二月', '三月', '四月', '五月', '六月'],
      series: [
        { name: '系列一', values: [32, 54, 43, 76, 62, 88] },
        { name: '系列二', values: [22, 35, 58, 48, 72, 63] },
      ],
      points: [
        [10, 25],
        [20, 36],
        [30, 28],
        [45, 52],
        [55, 43],
        [65, 75],
        [78, 68],
        [88, 91],
      ],
      nodes: [
        { name: '来源 A' },
        { name: '来源 B' },
        { name: '处理中心' },
        { name: '用途 A' },
        { name: '用途 B' },
      ],
      links: [
        { source: '来源 A', target: '处理中心', value: 40 },
        { source: '来源 B', target: '处理中心', value: 30 },
        { source: '处理中心', target: '用途 A', value: 45 },
        { source: '处理中心', target: '用途 B', value: 25 },
      ],
    },
  }
}
const chartPresets: [ChartKind, string, string, string][] = [
  ['line', '基础折线图', '折线与面积', 'chart-line'],
  ['smooth-line', '曲线图', '折线与面积', 'chart-line'],
  ['multi-line', '多折线图', '折线与面积', 'chart-line'],
  ['step-line', '阶梯折线图', '折线与面积', 'chart-line'],
  ['area', '基础面积图', '折线与面积', 'chart-area'],
  ['stacked-area', '堆叠面积图', '折线与面积', 'chart-area'],
  ['bar', '基础柱状图', '柱状与条形', 'chart-bar'],
  ['grouped-bar', '分组柱状图', '柱状与条形', 'chart-bar'],
  ['stacked-bar', '堆叠柱状图', '柱状与条形', 'chart-bar'],
  ['gradient-bar', '渐变柱状图', '柱状与条形', 'chart-bar'],
  ['horizontal-bar', '基础条形图', '柱状与条形', 'chart-bar'],
  ['stacked-horizontal-bar', '堆叠条形图', '柱状与条形', 'chart-bar'],
  ['pie', '饼图', '饼图与环图', 'chart-pie'],
  ['donut', '环形图', '饼图与环图', 'chart-pie'],
  ['rounded-donut', '圆角环图', '饼图与环图', 'chart-pie'],
  ['rose', '玫瑰图', '饼图与环图', 'chart-pie'],
  ['scatter', '散点图', '散点与雷达', 'chart-scatter'],
  ['effect-scatter', '涟漪散点图', '散点与雷达', 'chart-scatter'],
  ['radar', '雷达图', '散点与雷达', 'radar'],
  ['round-radar', '圆形雷达图', '散点与雷达', 'radar'],
  ['gauge', '基础仪表盘', '仪表与关系', 'gauge'],
  ['progress-gauge', '进度仪表盘', '仪表与关系', 'gauge'],
  ['graph', '关系图', '仪表与关系', 'network'],
  ['sankey', '桑基图', '仪表与关系', 'network'],
  ['heatmap', '热力图', '仪表与关系', 'grid'],
  ['status-trend', '在线状态趋势', '后台业务图表', 'chart-line'],
  ['energy', '能耗图', '后台业务图表', 'chart-bar'],
  ['energy-table', '能耗表', '后台业务图表', 'table'],
]
export const chartOptions = chartPresets.map(([value, label]) => ({ value, label }))
const formPresets: [WidgetKind, string, string, number, number][] = [
  ['input', '文本输入框', 'input', 280, 80],
  ['textarea', '多行输入框', 'input', 320, 150],
  ['password', '密码输入框', 'lock', 280, 80],
  ['number', '数字输入框', 'hash', 260, 80],
  ['select', '下拉选择框', 'select', 280, 80],
  ['multiselect', '多选下拉框', 'select', 320, 80],
  ['radio', '单选框', 'circle', 350, 90],
  ['checkbox', '多选框', 'check-square', 350, 90],
  ['switch', '开关', 'toggle', 190, 80],
  ['slider', '滑块', 'sliders', 300, 90],
  ['date', '日期选择器', 'calendar', 280, 80],
  ['datetime', '日期时间选择器', 'calendar', 320, 80],
  ['time', '时间选择器', 'clock', 280, 80],
  ['color', '颜色选择器', 'palette', 260, 80],
  ['button', '按钮', 'button', 170, 62],
]
const panelPresets: [WidgetKind, string, string, number, number][] = [
  ['menu', '页面菜单', 'tabs', 640, 72],
  ['card', '卡片', 'card', 640, 420],
  ['tabs', '选项卡', 'tabs', 440, 260],
  ['table', '表格', 'table', 560, 340],
  ['video', '监控视频', 'monitor', 560, 340],
  ['statistic', '指标卡', 'hash', 240, 145],
  ['progress', '进度条', 'activity', 320, 115],
  ['list', '列表', 'list', 300, 230],
]
function definition(
  kind: WidgetKind,
  label: string,
  icon: string,
  width: number,
  height: number,
  category: string,
  group: string,
  chartKind?: ChartKind,
): SymbolDefinition {
  return {
    key: chartKind ? 'chart-' + chartKind : 'widget-' + kind,
    label,
    icon,
    category,
    group,
    pen: {
      name: 'studioWidget',
      width,
      height,
      lineWidth: 0,
      fontSize: 14,
      text: '',
      disableInput: true,
      widget: createWidget(kind, label, chartKind),
    },
  }
}
export const widgetSymbols = [
  ...formPresets.map(([kind, label, icon, width, height]) =>
    definition(kind, label, icon, width, height, '表单', '表单控件'),
  ),
  ...panelPresets.map(([kind, label, icon, width, height]) =>
    definition(kind, label, icon, width, height, '面板', '面板与展示'),
  ),
  ...chartPresets.map(([kind, label, group, icon]) =>
    definition('chart', label, icon, 480, 300, '图表', group, kind),
  ),
]

// 组件配置只允许结构化数据；不接受脚本、HTML 或可执行的图表配置。
export function parseWidget(input: unknown): WidgetConfig {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new Error('组件配置格式不正确')
  const source = input as Record<string, unknown>
  if (!widgetKinds.includes(source.kind as WidgetKind)) throw new Error('不支持的组件类型')
  const result = createWidget(source.kind as WidgetKind, '')
  if (result.kind === 'menu') result.menu = parseMenuSettings(source.menu)
  if (result.kind === 'card') result.card = parseCardSettings(source.card)
  if (result.kind === 'model3d')
    result.model =
      source.model === undefined ? createModelSettings() : parseModelSettings(source.model)
  if (result.kind === 'video')
    result.video =
      source.video === undefined ? createVideoSettings() : parseVideoSettings(source.video)
  if (result.kind === 'video')
    result.video =
      source.video === undefined ? createVideoSettings() : parseVideoSettings(source.video)
  if (result.kind === 'chart') result.chartSource = source.chartSource === undefined
    ? createChartSource(source.chartKind === 'status-trend' ? 'status' : ['energy', 'energy-table'].includes(String(source.chartKind)) ? 'energy' : 'static')
    : parseChartSource(source.chartSource)
  const string = (v: unknown, max = 4000) => (typeof v === 'string' ? v.slice(0, max) : '')
  for (const key of ['title', 'placeholder', 'content', 'unit'] as const)
    if (source[key] !== undefined) result[key] = string(source[key])
  result.theme = source.theme === 'dark' || source.theme === 'light' ? source.theme : 'canvas'
  result.color =
    typeof source.color === 'string' && /^#[\da-f]{6}$/i.test(source.color)
      ? source.color
      : result.color
  for (const key of ['disabled', 'striped', 'legend'] as const)
    if (typeof source[key] === 'boolean') result[key] = source[key]
  for (const key of ['min', 'max', 'step', 'pageSize'] as const) {
    if (source[key] !== undefined) {
      if (typeof source[key] !== 'number' || !Number.isFinite(source[key]))
        throw new Error('组件数值必须是有限数字')
      result[key] = source[key]
    }
  }
  if (result.max < result.min || result.step <= 0) throw new Error('范围或步长设置不正确')
  result.pageSize = Math.max(1, Math.min(100, Math.round(result.pageSize)))
  const value = source.value
  if (
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value))
  )
    result.value = typeof value === 'string' ? string(value) : value
  else if (Array.isArray(value) && value.every((v) => typeof v === 'string'))
    result.value = value.slice(0, 100).map((v) => string(v))
  const objects = (v: unknown, max: number) => {
    if (
      !Array.isArray(v) ||
      v.length > max ||
      v.some((x) => !x || typeof x !== 'object' || Array.isArray(x))
    )
      throw new Error('数据必须是对象数组，且不能超过 ' + max + ' 项')
    return v as Record<string, unknown>[]
  }
  const safeKey = (v: unknown) => {
    const key = string(v, 80)
    if (!key || ['__proto__', 'constructor', 'prototype'].includes(key))
      throw new Error('字段标识不正确')
    return key
  }
  const unique = (values: string[]) => {
    if (new Set(values).size !== values.length) throw new Error('选项或字段标识不能重复')
  }
  if (source.options !== undefined) {
    result.options = objects(source.options, 100).map((o) => ({
      label: string(o.label, 120),
      value: safeKey(o.value),
    }))
    unique(result.options.map((o) => o.value))
  }
  if (source.tabs !== undefined) {
    result.tabs = objects(source.tabs, 30).map((o) => ({
      key: safeKey(o.key),
      label: string(o.label, 120),
      content: string(o.content),
    }))
    unique(result.tabs.map((o) => o.key))
  }
  if (source.columns !== undefined) {
    result.columns = objects(source.columns, 30).map(parseTableColumn)
    unique(result.columns.map((o) => o.key))
  }
  if (source.rows !== undefined)
    result.rows = objects(source.rows, 500).map((row) =>
      Object.fromEntries(
        Object.entries(row).map(([key, value]) => {
          safeKey(key)
          if (
            !['string', 'number', 'boolean'].includes(typeof value) ||
            (typeof value === 'number' && !Number.isFinite(value))
          )
            throw new Error('表格单元格只支持文字、数值或布尔值')
          return [key, typeof value === 'string' ? string(value) : value] as [
            string,
            string | number | boolean,
          ]
        }),
      ),
    )
  if (result.kind === 'table') {
    result.tablePointMode = source.tablePointMode === true
    result.tablePagination = source.tablePagination !== false
    result.tableCells = parseTableCells(source.tableCells, result)
  }
  if (source.chartKind !== undefined) {
    if (!chartKinds.includes(source.chartKind as ChartKind)) throw new Error('不支持的图表类型')
    result.chartKind = source.chartKind as ChartKind
  }
  if (source.chartData !== undefined) {
    if (
      !source.chartData ||
      typeof source.chartData !== 'object' ||
      Array.isArray(source.chartData)
    )
      throw new Error('图表数据格式不正确')
    const data = source.chartData as Record<string, unknown>
    const numbers = (v: unknown, max: number) => {
      if (
        !Array.isArray(v) ||
        v.length > max ||
        v.some((x) => typeof x !== 'number' || !Number.isFinite(x))
      )
        throw new Error('图表数列必须是有限数字，且不能超过 ' + max + ' 项')
      return v as number[]
    }
    if (data.categories !== undefined) {
      if (
        !Array.isArray(data.categories) ||
        data.categories.length > 500 ||
        data.categories.some((x) => typeof x !== 'string')
      )
        throw new Error('分类必须是文字数组，最多 500 项')
      result.chartData.categories = data.categories.map((x) => string(x, 120))
    }
    if (data.series !== undefined)
      result.chartData.series = objects(data.series, 12).map((o) => ({
        name: string(o.name, 120),
        values: Array.isArray(o.values) && o.values.length <= 500 && o.values.every(v => v === null || typeof v === 'number' && Number.isFinite(v))
          ? o.values as (number | null)[] : (() => { throw new Error('图表数列必须是有限数字或空值，最多 500 项') })(),
      }))
    if (data.points !== undefined) {
      if (!Array.isArray(data.points) || data.points.length > 1000)
        throw new Error('散点最多 1000 项')
      result.chartData.points = data.points.map((p) => {
        const point = numbers(p, 3)
        if (point.length < 2) throw new Error('每个点至少需要 X、Y 两个数值')
        return point
      })
    }
    if (data.nodes !== undefined)
      result.chartData.nodes = objects(data.nodes, 100).map((o) => ({ name: safeKey(o.name) }))
    unique(result.chartData.nodes.map((n) => n.name))
    if (data.links !== undefined)
      result.chartData.links = objects(data.links, 300).map((o) => {
        if (typeof o.value !== 'number' || !Number.isFinite(o.value) || o.value < 0)
          throw new Error('关系权重必须是非负数')
        return { source: safeKey(o.source), target: safeKey(o.target), value: o.value }
      })
    const names = new Set(result.chartData.nodes.map((n) => n.name))
    if (result.chartData.links.some((l) => !names.has(l.source) || !names.has(l.target)))
      throw new Error('关系连线必须引用已有节点')
  }
  if (result.chartKind === 'sankey') {
    const visiting = new Set<string>(),
      visited = new Set<string>()
    const visit = (name: string): void => {
      if (visiting.has(name)) throw new Error('桑基图不能包含循环连线')
      if (visited.has(name)) return
      visiting.add(name)
      for (const link of result.chartData.links.filter((l) => l.source === name)) visit(link.target)
      visiting.delete(name)
      visited.add(name)
    }
    result.chartData.nodes.forEach((n) => visit(n.name))
  }
  return result
}
