import type { EChartsCoreOption } from 'echarts/core'
import type { WidgetConfig } from './widgets'

export function chartOption(config: WidgetConfig, dark: boolean): EChartsCoreOption {
  const c = config,
    data = c.chartData,
    kind = c.chartKind
  const text = dark ? '#b7c5da' : '#64748b',
    line = dark ? '#344154' : '#e7edf5'
  const palette = [c.color, '#48c6a0', '#f2ba60', '#a28aef', '#55bfd3', '#ef8497']
  const base: EChartsCoreOption = {
    animation: false,
    backgroundColor: 'transparent',
    color: palette,
    textStyle: { color: text, fontFamily: 'Microsoft YaHei, sans-serif' },
    tooltip: { trigger: 'item', renderMode: 'richText', confine: true },
    legend: {
      show: c.legend,
      bottom: 2,
      textStyle: { color: text, fontSize: 11 },
      itemWidth: 12,
      itemHeight: 8,
    },
  }
  if (['pie', 'donut', 'rounded-donut', 'rose'].includes(kind))
    return {
      ...base,
      series: [
        {
          type: 'pie',
          radius: kind.includes('donut') ? ['40%', '68%'] : '65%',
          center: ['50%', '47%'],
          roseType: kind === 'rose' ? 'radius' : undefined,
          itemStyle:
            kind === 'rounded-donut'
              ? { borderRadius: 7, borderWidth: 3, borderColor: dark ? '#1e2735' : '#ffffff' }
              : undefined,
          label: { color: text, fontSize: 11, overflow: 'truncate', width: 65 },
          data: data.categories.map((name, i) => ({
            name,
            value: Math.max(0, data.series[0]?.values[i] ?? 0),
          })),
        },
      ],
    }
  if (kind.includes('gauge'))
    return {
      ...base,
      legend: { show: false },
      series: [
        {
          type: 'gauge',
          min: c.min,
          max: c.max,
          radius: '86%',
          center: ['50%', '53%'],
          startAngle: kind === 'progress-gauge' ? 90 : 210,
          endAngle: kind === 'progress-gauge' ? -270 : -30,
          progress: { show: true, width: 12, roundCap: true },
          axisLine: { lineStyle: { width: 12, color: [[1, line]] } },
          axisTick: { show: kind !== 'progress-gauge', lineStyle: { color: text } },
          splitLine: { show: kind !== 'progress-gauge', length: 9, lineStyle: { color: text } },
          axisLabel: { show: kind !== 'progress-gauge', color: text, fontSize: 10, distance: 16 },
          pointer: { show: kind !== 'progress-gauge', width: 4 },
          title: { show: false },
          detail: {
            valueAnimation: false,
            fontSize: 28,
            color: c.color,
            offsetCenter: [0, kind === 'progress-gauge' ? 0 : '60%'],
            formatter: '{value}' + c.unit,
          },
          data: [{ value: Number(c.value) || 0 }],
        },
      ],
    }
  if (kind.includes('radar')) {
    const max = Math.max(100, ...data.series.flatMap((s) => s.values.filter((v): v is number => v !== null)))
    return {
      ...base,
      radar: {
        shape: kind === 'round-radar' ? 'circle' : 'polygon',
        radius: '63%',
        center: ['50%', '45%'],
        indicator: data.categories.map((name) => ({ name, max })),
        axisName: { color: text, fontSize: 11 },
        splitLine: { lineStyle: { color: line } },
        axisLine: { lineStyle: { color: line } },
        splitArea: { show: false },
      },
      series: [
        {
          type: 'radar',
          areaStyle: { opacity: 0.15 },
          data: data.series.map((s) => ({ name: s.name, value: s.values })),
        },
      ],
    }
  }
  if (kind === 'graph' || kind === 'sankey')
    return {
      ...base,
      legend: { show: false },
      series: [
        {
          type: kind,
          ...(kind === 'graph'
            ? { layout: 'circular', roam: true, symbolSize: 32, edgeSymbol: ['none', 'arrow'] }
            : { left: 12, right: 58, top: 15, bottom: 15, nodeGap: 24 }),
          label: { show: true, color: text },
          lineStyle: { color: 'source', opacity: 0.35, curveness: 0.3 },
          emphasis: { focus: 'adjacency' },
          data: data.nodes.map((n) => ({ ...n })),
          links: data.links.map((l) => ({ ...l })),
        },
      ],
    }
  const axis = {
    axisLine: { lineStyle: { color: line } },
    axisTick: { show: false },
    axisLabel: { color: text, fontSize: 10 },
    splitLine: { lineStyle: { color: line } },
  }
  const grid = { left: 16, right: 20, top: 18, bottom: kind === 'status-trend' ? (c.legend ? 70 : 42) : c.legend ? 42 : 16, containLabel: true }
  if (kind.includes('scatter'))
    return {
      ...base,
      legend: { show: false },
      grid,
      xAxis: { ...axis, type: 'value' },
      yAxis: { ...axis, type: 'value' },
      series: [
        {
          type: kind === 'effect-scatter' ? 'effectScatter' : 'scatter',
          symbolSize: 12,
          rippleEffect: { scale: 2.3 },
          data: data.points,
        },
      ],
    }
  if (kind === 'heatmap') {
    const cells = data.series.flatMap((series, y) =>
      series.values.slice(0, data.categories.length).flatMap((v, x) => v === null ? [] : [[x, y, v]]),
    )
    return {
      ...base,
      legend: { show: false },
      grid: { ...grid, bottom: 58 },
      xAxis: { ...axis, type: 'category', data: data.categories, splitArea: { show: true } },
      yAxis: {
        ...axis,
        type: 'category',
        data: data.series.map((s) => s.name),
        splitArea: { show: true },
      },
      visualMap: {
        min: Math.min(0, ...cells.map((c) => c[2]!)),
        max: Math.max(1, ...cells.map((c) => c[2]!)),
        calculable: true,
        orient: 'horizontal',
        left: 'center',
        bottom: 0,
        textStyle: { color: text },
        inRange: { color: [dark ? '#253448' : '#edf3ff', c.color] },
      },
      series: [
        {
          type: 'heatmap',
          data: cells,
          label: { show: true },
          itemStyle: { borderWidth: 2, borderColor: dark ? '#1e2735' : '#fff' },
        },
      ],
    }
  }
  const horizontal = kind.includes('horizontal'),
    stacked = kind.includes('stacked')
  const multi = stacked || kind === 'multi-line' || kind === 'grouped-bar' || ['status-trend', 'energy'].includes(kind) || (c.chartSource?.source !== undefined && c.chartSource.source !== 'static')
  const bar = kind.includes('bar') || kind === 'energy'
  const category = { ...axis, type: 'category', data: data.categories, boundaryGap: bar }
  const value = { ...axis, type: 'value' }
  return {
    ...base,
    grid,
    tooltip: { trigger: 'axis', renderMode: 'richText', confine: true },
    xAxis: horizontal ? value : category,
    yAxis: kind === 'status-trend' ? { ...value, min: 0, max: 1, interval: 1, axisLabel: { ...axis.axisLabel, formatter: (v: number) => v === 1 ? '在线' : v === 0 ? '离线' : '' } } : horizontal ? category : value,
    ...(kind === 'status-trend' ? { dataZoom: [{ type: 'inside', filterMode: 'none' }, { type: 'slider', height: 16, bottom: c.legend ? 28 : 4 }] } : {}),
    series: (multi ? data.series : data.series.slice(0, 1)).map((s) => ({
      name: s.name,
      type: bar ? 'bar' : 'line',
      data: s.values,
      barMaxWidth: 34,
      stack: stacked ? 'total' : undefined,
      smooth: kind === 'smooth-line' || kind.includes('area'),
      step: kind === 'step-line' || kind === 'status-trend' ? 'end' : undefined,
      symbolSize: 5,
      lineStyle: { width: 2.5 },
      areaStyle: kind.includes('area') ? { opacity: 0.22 } : undefined,
      itemStyle: bar
        ? {
            borderRadius: 3,
            ...(kind === 'gradient-bar'
              ? {
                  color: {
                    type: 'linear',
                    x: 0,
                    y: 0,
                    x2: 0,
                    y2: 1,
                    colorStops: [
                      { offset: 0, color: c.color },
                      { offset: 1, color: c.color + '40' },
                    ],
                  },
                }
              : {}),
          }
        : undefined,
    })),
  }
}
