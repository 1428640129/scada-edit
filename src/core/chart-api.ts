import type { createLegacyApi } from './legacy-api'
import { isRecord, textId } from './point-protocol'
import { chartRange, type ChartSource, type ChartSeriesBinding } from './chart-source'

export interface BackendChartData {
  categories: string[]
  series: { name: string; values: (number | null)[] }[]
}
const unwrap = (raw: unknown) => isRecord(raw) && Object.hasOwn(raw, 'data') ? raw.data : raw
const numeric = (raw: unknown): number | null => raw === null || raw === undefined || typeof raw === 'string' && !raw.trim()
  || !['number', 'string', 'boolean'].includes(typeof raw) || !Number.isFinite(Number(raw)) ? null : Number(raw)

/** Keep binding order (including duplicate point IDs and empty rows), and preserve missing samples. */
export function axisChartData(raw: unknown, bindings: ChartSeriesBinding[], energy = false): BackendChartData {
  const data = unwrap(raw)
  if (!isRecord(data)) throw new Error('图表接口数据格式不正确')
  const x = energy ? data.timeList : data.xaxis
  const y = energy ? data.dataMap : data.yaxis
  if (!Array.isArray(x) || !Array.isArray(y)) throw new Error('图表接口缺少时间轴或数列')
  const categories = x.slice(0, 5000).map(textId)
  // Older bar APIs return a flat array, while newer APIs return name/dataList series.
  const list = y.length && !isRecord(y[0]) && !Array.isArray(y[0]) ? [{ dataList: y }] : y
  let index = 0
  const rows = bindings.length ? bindings : list.slice(0, 12).map(() => undefined)
  return { categories, series: rows.map((binding, i) => {
    const configured = !binding || (energy ? !!binding.groupId || !!binding.pointIds.length : !!binding.pointId)
    const item = configured ? list[index++] : undefined
    const values = Array.isArray(item) ? item : isRecord(item) && Array.isArray(item.dataList) ? item.dataList : []
    return { name: binding?.name || (isRecord(item) ? textId(item.name) : '') || `系列${i + 1}`,
      values: categories.map((_, j) => numeric(values[j])) }
  }) }
}
export function statusChartData(rows: { binding: ChartSeriesBinding; data: unknown }[]): BackendChartData {
  const series = rows.map(({ binding, data }, i) => {
    const value = unwrap(data)
    if (!isRecord(value) || !Array.isArray(value.points)) return { name: binding.name || `系列${i + 1}`, points: [] }
    return { name: binding.name || textId(value.targetName) || `系列${i + 1}`,
      points: value.points.filter(isRecord).map(p => ({ time: textId(p.time), value: numeric(p.value) })) }
  })
  const categories = [...new Set(series.flatMap(s => s.points.map(p => p.time)).filter(Boolean))]
    .sort((a, b) => {
      const av = Date.parse(a.replace(/-/g, '/')), bv = Date.parse(b.replace(/-/g, '/'))
      return Number.isFinite(av) && Number.isFinite(bv) ? av - bv : a.localeCompare(b)
    }).slice(0, 5000)
  return { categories, series: series.map(s => {
    const byTime = new Map(s.points.map(p => [p.time, p.value]))
    return { name: s.name, values: categories.map(t => byTime.get(t) ?? null) }
  }) }
}
export async function queryChart(api: ReturnType<typeof createLegacyApi>, source: ChartSource,
  active: () => boolean = () => true): Promise<BackendChartData> {
  if (source.source === 'line' || source.source === 'bar') {
    const pointIdList = source.series.map(s => s.pointId).filter(Boolean).join(',')
    if (!pointIdList) throw new Error('请先为图表系列选择点位')
    return axisChartData(await api.request(`/editor/component/${source.source === 'line' ? 'lineChart' : 'barChart'}`,
      { pointIdList }), source.series)
  }
  if (source.source === 'status') {
    const range = chartRange(source)
    // A failed series must not silently turn into a zero-valued/offline line.
    const rows = await Promise.all(source.series.map(async binding => ({ binding,
      data: binding.gatewayId ? await api.request('/captureAlarm/statusTrend', {
        gatewayId: binding.gatewayId, ...range, ...(binding.pointId ? { pointId: binding.pointId } : {}),
      }) : null,
    })))
    return statusChartData(rows)
  }
  if (source.source !== 'energy') throw new Error('请选择后台图表数据源')
  const pointList: string[][] = []
  for (const binding of source.series) {
    if (!active()) throw new Error('图表查询已取消')
    if (binding.groupId) {
      const rows: Record<string, unknown>[] = []
      for (let page = 1; page <= 100; page++) {
        if (!active()) throw new Error('图表查询已取消')
        const result = await api.list('/point/getPointByGroupIdPage', { pointGroupId: binding.groupId }, page, 100)
        rows.push(...result.rows)
        if (result.rows.length < 100 || rows.length >= result.total) break
        if (page === 100) throw new Error('能耗分组超过 10000 个点位，请缩小分组范围')
      }
      const ids = [...new Set(rows.map(row => textId(row.pointId ?? row.id)).filter(Boolean))]
      if (!ids.length) throw new Error(`能耗分组 ${binding.name || binding.groupId} 中没有点位`)
      pointList.push(ids)
    } else if (binding.pointIds.length) pointList.push([...binding.pointIds])
  }
  if (!active()) throw new Error('图表查询已取消')
  if (!pointList.length) throw new Error('请先为能耗系列选择统计点位或分组')
  return axisChartData(await api.request('/editor/component/energyStatistics', {},
    { pointList, timeFlag: source.timeDimension }), source.series, true)
}
