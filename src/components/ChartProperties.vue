<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { NSelect, NInput, NInputNumber, NButton, NDatePicker, NAlert } from 'naive-ui'
import PointPicker from './PointPicker.vue'
import { useDataSourceStore } from '../stores/data-source'
import { createChartSource, emptyChartSeries, chartTime, type ChartSource, type ChartSourceMode, type ChartSeriesBinding } from '../core/chart-source'
import type { WidgetConfig } from '../core/widgets'
import type { DataPoint } from '../core/types'
import { textId } from '../core/point-protocol'
import { pointGroupOption } from '../core/point-groups'
const props = defineProps<{ widget: WidgetConfig }>()
const emit = defineEmits<{ update: [widget: WidgetConfig] }>()
const data = useDataSourceStore()
const source = computed(() => props.widget.chartSource ?? createChartSource())
function patch(p: Partial<ChartSource>) {
  emit('update', { ...props.widget, chartSource: { ...source.value, ...p } })
}
function row(index: number, value: Partial<ChartSeriesBinding>) {
  patch({ series: source.value.series.map((s, i) => i === index ? { ...s, ...value } : s) })
}
function changeSource(value: ChartSourceMode) {
  const kind = value === 'line' ? 'multi-line' : value === 'bar' ? 'grouped-bar'
    : value === 'status' ? 'status-trend' : value === 'energy'
    ? (props.widget.chartKind === 'energy-table' ? 'energy-table' : 'energy') : props.widget.chartKind
  emit('update', { ...props.widget, chartKind: kind, chartSource: {
    ...source.value, source: value, series: source.value.series.length ? source.value.series : [emptyChartSeries()],
  } })
}
const picker = ref(false), editing = ref(-1)
function pick(i: number) { editing.value = i; picker.value = true }
function picked(point: DataPoint) {
  if (!source.value.series[editing.value]) return
  row(editing.value, { pointId: point.id, pointName: point.name, gatewayId: point.gatewayId || '',
    ...(!source.value.series[editing.value]!.name ? { name: point.name } : {}) })
}
const range = computed<[number, number] | null>(() => {
  const a = Date.parse(source.value.startTime.replace(/-/g, '/')), b = Date.parse(source.value.endTime.replace(/-/g, '/'))
  return Number.isFinite(a) && Number.isFinite(b) ? [a, b] : null
})
function setRange(value: [number, number] | null) {
  patch({ startTime: value ? chartTime(new Date(value[0])) : '', endTime: value ? chartTime(new Date(value[1])) : '' })
}
type Catalog = 'gateways' | 'points' | 'groups'
const catalogs = ref<Record<Catalog, { label: string; value: string }[]>>({ gateways: [], points: [], groups: [] })
const pages: Record<Catalog, number> = { gateways: 0, points: 0, groups: 0 }
const more = ref<Record<Catalog, boolean>>({ gateways: true, points: true, groups: true })
const busy = ref<Record<Catalog, boolean>>({ gateways: false, points: false, groups: false })
const error = ref('')
const failedCatalog = ref<Catalog>('points')
let epoch = 0
watch(() => [data.config.apiBase, data.config.clientId], () => {
  epoch++
  for (const key of ['gateways', 'points', 'groups'] as const) {
    catalogs.value[key] = []; pages[key] = 0; more.value[key] = true; busy.value[key] = false
  }
  error.value = ''
})
onBeforeUnmount(() => { epoch++ })
async function load(key: Catalog, next = false) {
  if (busy.value[key] || (!next && pages[key])) return
  const version = epoch
  busy.value[key] = true; error.value = ''
  try {
    const page = pages[key] + 1
    const result = await data.api.list(key === 'gateways' ? '/gateway/list' : key === 'points'
      ? '/pointStatisticsConfig/list' : '/pointGroup/list', {}, page, 100)
    if (version !== epoch) return
    const list = result.rows.map(r => key === 'groups' ? pointGroupOption(r) : ({
      value: textId(key === 'gateways' ? r.gatewayId ?? r.id
        : r.pointId ?? r.point_id ?? r.bindPointId ?? r.bind_point_id ?? r.id),
      label: textId(key === 'gateways' ? r.gatewayName ?? r.name
        : r.pointName ?? r.point_name ?? r.name ?? r.title ?? r.pointNum ?? r.pointId ?? r.id) }))
      .filter(r => r.value)
    catalogs.value[key] = [...new Map([...catalogs.value[key], ...list].map(r => [r.value, r])).values()]
    pages[key] = page; more.value[key] = result.rows.length === 100 && page * 100 < result.total
  } catch (cause) { if (version === epoch) { failedCatalog.value = key; error.value = (cause as Error).message } }
  finally { if (version === epoch) busy.value[key] = false }
}
function choices(key: Catalog, ids: string[]) {
  return [...new Map([...ids.filter(Boolean).map(value => ({ label: value, value })), ...catalogs.value[key]]
    .map(r => [r.value, r])).values()]
}
</script>
<template>
  <section class="property-section chart-source-panel">
    <div class="section-label">图表数据源</div>
    <NSelect :value="source.source" aria-label="图表数据源" :options="[
      { label: '静态数据 / 单点实时绑定', value: 'static' },
      { label: '后台折线图', value: 'line' }, { label: '后台柱状图', value: 'bar' },
      { label: '在线状态趋势', value: 'status' }, { label: '能耗统计', value: 'energy' },
    ]" @update:value="changeSource" />
    <template v-if="source.source !== 'static'">
      <label class="field-label">刷新间隔（秒）</label>
      <NInputNumber :value="source.refreshSeconds" :min="1" :max="3600"
        :input-props="{ 'aria-label': '图表刷新间隔' }" @update:value="patch({ refreshSeconds: $event ?? 3 })" />
      <template v-if="source.source === 'status'">
        <label class="field-label">查询时间</label>
        <NSelect :value="source.rangeMode" aria-label="趋势时间方式" :options="[
          { label: '最近一段时间', value: 'recent' }, { label: '固定起止时间', value: 'fixed' },
        ]" @update:value="patch({ rangeMode: $event })" />
        <NInputNumber v-if="source.rangeMode === 'recent'" :value="source.hours" :min="1" :max="8760"
          :input-props="{ 'aria-label': '趋势最近小时数' }" @update:value="patch({ hours: $event ?? 24 })">
          <template #suffix>小时</template>
        </NInputNumber>
        <NDatePicker v-else :value="range" type="datetimerange" clearable
          start-placeholder="开始时间" end-placeholder="结束时间" @update:value="setRange" />
      </template>
      <template v-if="source.source === 'energy'">
        <label class="field-label">时间维度</label>
        <NSelect :value="source.timeDimension" aria-label="能耗时间维度" :options="[
          { label: '日', value: 'date' }, { label: '月', value: 'month' }, { label: '年', value: 'year' },
        ]" @update:value="patch({ timeDimension: $event })" />
        <label class="field-label">展示方式</label>
        <NSelect :value="widget.chartKind === 'energy-table' ? 'energy-table' : 'energy'" aria-label="能耗展示方式"
          :options="[{ label: '能耗图', value: 'energy' }, { label: '能耗表', value: 'energy-table' }]"
          @update:value="emit('update', { ...widget, chartKind: $event })" />
      </template>
      <div class="series-heading"><strong>数据系列</strong>
        <NButton size="small" :disabled="source.series.length >= 12" @click="patch({ series: [...source.series, emptyChartSeries()] })">新增系列</NButton>
      </div>
      <article v-for="(s, i) in source.series" :key="i" class="chart-series">
        <div class="series-title"><span>系列 {{ i + 1 }}</span><NButton text type="error" size="tiny"
          :aria-label="'删除图表系列 ' + (i + 1)" @click="patch({ series: source.series.filter((_, n) => i !== n) })">删除</NButton></div>
        <NInput :value="s.name" placeholder="系列名称" :input-props="{ 'aria-label': '图表系列名称 ' + (i + 1) }"
          @update:value="row(i, { name: $event })" />
        <template v-if="source.source === 'energy'">
          <NSelect :value="s.bindingType" :aria-label="'能耗绑定方式 ' + (i + 1)"
            :options="[{ label: '统计点位（可多选合并）', value: 'points' }, { label: '点位分组', value: 'group' }]"
            @update:value="row(i, { bindingType: $event, groupId: '', pointIds: [] })" />
          <NSelect v-if="s.bindingType === 'group'" :value="s.groupId || null" filterable
            :aria-label="'能耗分组 ' + (i + 1)" placeholder="选择点位分组" :options="choices('groups', [s.groupId])"
            :loading="busy.groups" @focus="load('groups')" @update:value="row(i, { groupId: $event || '' })" />
          <NSelect v-else :value="s.pointIds" multiple filterable :aria-label="'能耗统计点位 ' + (i + 1)"
            placeholder="选择统计点位" :options="choices('points', s.pointIds)" :loading="busy.points"
            @focus="load('points')" @update:value="row(i, { pointIds: $event })" />
        </template>
        <template v-else>
          <NSelect v-if="source.source === 'status'" :value="s.gatewayId || null" filterable
            :aria-label="'趋势网关 ' + (i + 1)" placeholder="选择网关" :options="choices('gateways', [s.gatewayId])"
            :loading="busy.gateways" @focus="load('gateways')"
            @update:value="row(i, { gatewayId: $event || '', pointId: '', pointName: '' })" />
          <div class="series-point"><span :title="s.pointId">{{ s.pointName || s.pointId || (source.source === 'status' ? '未选点位时查询整个网关' : '尚未选择点位') }}</span>
            <NButton size="small" :aria-label="'选择系列点位 ' + (i + 1)" @click="pick(i)">选择点位</NButton>
            <NButton v-if="s.pointId" text size="small" :aria-label="'清除系列点位 ' + (i + 1)" @click="row(i, { pointId: '', pointName: '' })">清除</NButton>
          </div>
        </template>
      </article>
      <div v-if="source.source === 'energy'" class="catalog-actions">
        <NButton v-if="more.points" size="tiny" :loading="busy.points" @click="load('points', true)">加载更多统计点位</NButton>
        <NButton v-if="more.groups" size="tiny" :loading="busy.groups" @click="load('groups', true)">加载更多分组</NButton>
      </div>
      <NButton v-if="source.source === 'status' && more.gateways" size="tiny" :loading="busy.gateways" @click="load('gateways', true)">加载更多网关</NButton>
      <NAlert v-if="error" type="error" :show-icon="false">{{ error }}<NButton text @click="load(failedCatalog, true)">重试</NButton></NAlert>
      <p class="muted-description">进入预览后按配置刷新。每条系列独立绑定，查询结果不会覆盖设计数据。</p>
    </template>
    <PointPicker v-model:show="picker" :gateway-id="source.series[editing]?.gatewayId" :selected-id="source.series[editing]?.pointId" @select="picked" />
  </section>
</template>
<style scoped>
.chart-source-panel { display: flex; flex-direction: column; gap: 9px; }
.chart-source-panel .field-label { margin: 6px 0 0; }
.series-heading, .series-title, .series-point { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.series-heading { margin-top: 12px; font-size: 12px; }
.chart-series { display: flex; flex-direction: column; gap: 10px; padding: 12px; border: 1px solid var(--studio-border, #354357); border-radius: 8px; }
.series-title { color: var(--studio-secondary, #899bb5); font-size: 11px; }
.series-point span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; font-size: 11px; color: var(--studio-secondary, #899bb5); }
.catalog-actions { display: flex; flex-wrap: wrap; gap: 6px; }
</style>
