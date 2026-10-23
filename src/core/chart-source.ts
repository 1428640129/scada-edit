import { isRecord, textId } from './point-protocol'

export type ChartSourceMode = 'static' | 'line' | 'bar' | 'status' | 'energy'
export interface ChartSeriesBinding {
  bindingType: 'points' | 'group'
  name: string
  pointId: string
  pointName: string
  gatewayId: string
  pointIds: string[]
  groupId: string
}
export interface ChartSource {
  source: ChartSourceMode
  refreshSeconds: number
  timeDimension: 'date' | 'month' | 'year'
  rangeMode: 'recent' | 'fixed'
  hours: number
  startTime: string
  endTime: string
  series: ChartSeriesBinding[]
}
export const emptyChartSeries = (): ChartSeriesBinding => ({
  bindingType: 'points', name: '', pointId: '', pointName: '', gatewayId: '', pointIds: [], groupId: '',
})
export function createChartSource(source: ChartSourceMode = 'static'): ChartSource {
  return { source, refreshSeconds: 3, timeDimension: 'date', rangeMode: 'recent', hours: 24,
    startTime: '', endTime: '', series: [] }
}
export function parseChartSource(raw: unknown): ChartSource {
  if (raw === undefined) return createChartSource()
  if (!isRecord(raw)) throw new Error('图表数据源格式不正确')
  const result = createChartSource()
  if (!['static', 'line', 'bar', 'status', 'energy'].includes(String(raw.source)))
    throw new Error('图表数据源不支持')
  result.source = raw.source as ChartSourceMode
  for (const [key, min, max] of [['refreshSeconds', 1, 3600], ['hours', 1, 8760]] as const) {
    if (raw[key] !== undefined) {
      if (typeof raw[key] !== 'number' || !Number.isFinite(raw[key]) || raw[key] < min || raw[key] > max)
        throw new Error('图表刷新间隔或时间跨度超出范围')
      result[key] = raw[key]
    }
  }
  result.timeDimension = raw.timeDimension === 'month' || raw.timeDimension === 'year' ? raw.timeDimension : 'date'
  result.rangeMode = raw.rangeMode === 'fixed' ? 'fixed' : 'recent'
  result.startTime = textId(raw.startTime).slice(0, 30)
  result.endTime = textId(raw.endTime).slice(0, 30)
  if (raw.series !== undefined) {
    if (!Array.isArray(raw.series) || raw.series.length > 12) throw new Error('图表最多配置 12 条系列')
    result.series = raw.series.map((value) => {
      if (!isRecord(value)) throw new Error('图表系列格式不正确')
      const row = emptyChartSeries()
      for (const key of ['name', 'pointId', 'pointName', 'gatewayId', 'groupId'] as const)
        row[key] = textId(value[key]).slice(0, 200)
      row.bindingType = value.bindingType === 'group' || row.groupId ? 'group' : 'points'
      if (value.pointIds !== undefined) {
        if (!Array.isArray(value.pointIds) || value.pointIds.length > 500)
          throw new Error('单个能耗系列最多选择 500 个点位')
        row.pointIds = [...new Set(value.pointIds.map(textId).filter(Boolean))]
      }
      return row
    })
  }
  return result
}
export function chartTime(date: Date) {
  const n = (v: number) => String(v).padStart(2, '0')
  return `${date.getFullYear()}-${n(date.getMonth() + 1)}-${n(date.getDate())} ${n(date.getHours())}:${n(date.getMinutes())}:${n(date.getSeconds())}`
}
export function chartRange(source: ChartSource, now = new Date()) {
  if (source.rangeMode === 'recent') return {
    startTime: chartTime(new Date(now.getTime() - source.hours * 3600000)), endTime: chartTime(now),
  }
  const start = Date.parse(source.startTime.replace(/-/g, '/')),
    end = Date.parse(source.endTime.replace(/-/g, '/'))
  if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end)
    throw new Error('请选择有效的趋势起止时间，结束时间需晚于开始时间')
  return { startTime: source.startTime, endTime: source.endTime }
}
export function chartConfigured(source: ChartSource) {
  return source.series.some((s) => source.source === 'status' ? !!s.gatewayId
    : source.source === 'energy' ? !!s.groupId || !!s.pointIds.length : !!s.pointId)
}
