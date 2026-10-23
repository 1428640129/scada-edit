import { isRecord, textId } from './point-protocol'
import { createWidget, parseWidget } from './widgets'
import { createChartSource, emptyChartSeries, type ChartSourceMode } from './chart-source'
import { axisChartData } from './chart-api'

export function legacyChartWidget(raw: Record<string, unknown>) {
  const tag = textId(raw.tag || raw.type)
  const mode: Record<string, ChartSourceMode> = { 'chart-line-vue-new': 'line', 'chart-bar-vue-new': 'bar',
    'chart-trend-vue': 'status', 'chart-energy-vue': 'energy', 'chart-energy-table-vue': 'energy' }
  if (!mode[tag]) return
  const props = isRecord(raw.props) ? raw.props : {}
  const prop = (key: string) => isRecord(props[key]) && Object.hasOwn(props[key], 'val') ? props[key].val : props[key]
  const source = createChartSource(mode[tag])
  source.refreshSeconds = Math.max(1, Math.min(3600, Number(prop('timing') ?? 3000) / 1000 || 3))
  source.timeDimension = prop('timeDimension') === 'month' || prop('timeDimension') === 'year' ? prop('timeDimension') as 'month' | 'year' : 'date'
  source.startTime = textId(prop('trendStartTime')); source.endTime = textId(prop('trendEndTime'))
  source.rangeMode = source.startTime && source.endTime ? 'fixed' : 'recent'
  source.hours = Math.max(1, Math.min(8760, Number(prop('trendHours')) || 24))
  let groupUsed = false
  source.series = (Array.isArray(raw.binds) ? raw.binds.filter(isRecord) : []).slice(0, 12)
    .filter(b => {
      if (source.source !== 'energy' || textId(b.bind_type) !== '3') return true
      if (groupUsed) return false
      groupUsed = true; return true
    }).map(b => ({ ...emptyChartSeries(), bindingType: textId(b.bind_type) === '3' ? 'group' as const : 'points' as const,
      name: textId(b.bind_name), gatewayId: textId(b.bind_gateway_id),
      pointId: source.source === 'energy' ? '' : textId(b.bind_point_id),
      groupId: textId(b.bind_type) === '3' ? textId(b.bind_group_id) : '',
      pointIds: source.source === 'energy' ? textId(textId(b.bind_type) === '3' ? b.bind_group_point_ids : b.bind_point_id)
        .split(',').map(s => s.trim()).filter(Boolean) : [],
    }))
  const kind = tag === 'chart-energy-table-vue' ? 'energy-table' : source.source === 'energy' ? 'energy'
    : source.source === 'status' ? 'status-trend' : source.source === 'bar' ? 'grouped-bar' : 'multi-line'
  const widget = createWidget('chart', textId(prop('title') || raw.title) || '图表', kind)
  widget.chartSource = source
  try {
    const saved = prop('seriesData')
    const data = axisChartData(saved, source.series)
    widget.chartData = { ...widget.chartData, categories: data.categories.slice(0, 500),
      series: data.series.map(s => ({ ...s, values: s.values.slice(0, 500) })) }
  } catch { widget.chartData.categories = []; widget.chartData.series = [] }
  return parseWidget(widget)
}
