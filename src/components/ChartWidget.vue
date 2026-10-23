<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { init, use, type EChartsType } from 'echarts/core'
import {
  LineChart,
  BarChart,
  PieChart,
  ScatterChart,
  EffectScatterChart,
  RadarChart,
  GaugeChart,
  GraphChart,
  SankeyChart,
  HeatmapChart,
} from 'echarts/charts'
import {
  GridComponent,
  TooltipComponent,
  LegendComponent,
  VisualMapComponent,
  DataZoomComponent,
} from 'echarts/components'
import { SVGRenderer } from 'echarts/renderers'
import { chartOption } from '../core/chart-options'
import { useChartData } from '../core/useChartData'
import { createChartSource } from '../core/chart-source'
import type { WidgetConfig } from '../core/widgets'
use([
  LineChart,
  BarChart,
  PieChart,
  ScatterChart,
  EffectScatterChart,
  RadarChart,
  GaugeChart,
  GraphChart,
  SankeyChart,
  HeatmapChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  VisualMapComponent,
  DataZoomComponent,
  SVGRenderer,
])
const props = defineProps<{ config: WidgetConfig; dark: boolean; preview: boolean }>()
const restart = ref(0)
const source = computed(() => props.config.chartSource ?? createChartSource())
const backend = computed(() => source.value.source !== 'static')
const runtime = useChartData(computed(() => props.config), computed(() => props.preview), restart)
const displayed = computed(() => ({ ...props.config, chartData: { ...props.config.chartData,
  ...(backend.value && props.preview ? runtime.result.value ?? { categories: [], series: [] } : {}) } }))
const energyTable = computed(() => props.config.chartKind === 'energy-table')
const dimensionLabel = computed(() => ({ date: '日', month: '月', year: '年' }[source.value.timeDimension]))
const host = ref<HTMLDivElement>()
const error = ref('')
let chart: EChartsType | undefined
let observer: ResizeObserver | undefined
function update() {
  if (!chart) return
  try {
    chart.setOption(chartOption(displayed.value, props.dark), { notMerge: true })
    error.value = ''
  } catch {
    error.value = '图表数据格式不适用，请检查右侧配置。'
    chart.clear()
  }
}
function setup() {
  observer?.disconnect()
  chart?.dispose()
  chart = undefined
  if (energyTable.value) return
  chart = init(host.value!, undefined, { renderer: 'svg' })
  update()
  observer = new ResizeObserver(() => chart?.resize())
  observer.observe(host.value!)
}
onMounted(setup)
watch(energyTable, setup, { flush: 'post' })
watch(() => [displayed.value, props.dark], update, { deep: true })
onBeforeUnmount(() => {
  observer?.disconnect()
  chart?.dispose()
  chart = undefined
})
</script>
<template>
  <div class="widget-chart-body">
    <div v-show="!energyTable" ref="host" class="widget-chart" data-testid="chart-renderer"></div>
    <div v-if="energyTable" class="energy-table-wrap" data-testid="energy-table">
      <small>时间维度：{{ dimensionLabel }}</small>
      <div class="energy-table-scroll"><table><thead><tr><th>能耗</th><th v-for="(time, i) in displayed.chartData.categories" :key="i">{{ time }}</th></tr></thead>
        <tbody><tr v-for="(series, i) in displayed.chartData.series" :key="i"><th>{{ series.name }}</th>
          <td v-for="(_, j) in displayed.chartData.categories" :key="j">{{ series.values[j] ?? '—' }}</td></tr>
          <tr v-if="!displayed.chartData.series.length"><td :colspan="displayed.chartData.categories.length + 1">暂无数据</td></tr></tbody>
      </table></div>
    </div>
    <div v-if="backend && !preview && !source.series.length" class="chart-backend-note">在数据面板添加系列并选择点位，预览时查询后台。</div>
    <div v-if="backend && preview && runtime.pending.value && !runtime.result.value" class="chart-backend-note">正在查询图表…</div>
    <div v-if="backend && preview && runtime.error.value" class="chart-backend-error" role="status">{{ runtime.error.value }} <button type="button" @click="restart++">重试</button></div>
    <div v-if="error" class="widget-chart-error">{{ error }}</div>
  </div>
</template>

<style scoped>
.energy-table-wrap { height: 100%; min-height: 0; display: flex; flex-direction: column; gap: 8px; }
.energy-table-wrap small { text-align: center; opacity: .7; }
.energy-table-scroll { flex: 1; overflow: auto; }
.energy-table-scroll table { width: 100%; border-collapse: collapse; font-size: 12px; }
.energy-table-scroll th, .energy-table-scroll td { border: 1px solid var(--studio-border, #899bb54d); padding: 9px 12px; white-space: nowrap; text-align: center; }
.energy-table-scroll th { background: #899bb514; font-weight: 500; }
.chart-backend-note { position: absolute; inset: 40% 12px auto; text-align: center; font-size: 12px; opacity: .7; pointer-events: none; }
.chart-backend-error { position: absolute; bottom: 0; left: 0; right: 0; padding: 8px; font-size: 12px; color: #e76f6f; background: var(--studio-panel, #1e2735); }
.chart-backend-error button { color: inherit; cursor: pointer; background: none; border: 0; text-decoration: underline; }
</style>
