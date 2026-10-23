<script setup lang="ts">
import { useDraftClose } from '../core/useUnsavedClose'
import { computed, h, onBeforeUnmount, ref, watch } from 'vue'
import { NModal, NSelect, NInput, NButton, NDataTable, NPagination, NAlert, NRadio } from 'naive-ui'
import { useDataSourceStore } from '../stores/data-source'
import { devicePoints, normalizePoint, textId } from '../core/point-protocol'
import { pointGroupOption } from '../core/point-groups'
import type { DataPoint } from '../core/types'
const props = defineProps<{ show: boolean; selectedId?: string; gatewayId?: string }>()
const emit = defineEmits<{ 'update:show': [value: boolean]; select: [point: DataPoint] }>()
const data = useDataSourceStore()
const mode = ref<'gateway' | 'device' | 'group' | 'all'>('gateway')
const gateways = ref<Record<string, unknown>[]>([]),
  products = ref<Record<string, unknown>[]>([]),
  devices = ref<Record<string, unknown>[]>([]),
  groups = ref<Record<string, unknown>[]>([])
const gatewayId = ref<string | null>(null),
  productId = ref<string | null>(null),
  deviceId = ref<string | null>(null),
  groupId = ref<string | null>(null)
const keyword = ref(''),
  page = ref(1),
  total = ref(0),
  busy = ref(false),
  error = ref('')
const selected = ref<DataPoint>()
const rows = ref<DataPoint[]>([])
const scope = Symbol('point-picker')
let queryEpoch = 0
let catalogEpoch = 0
const options = (items: Record<string, unknown>[], id: string, name: string) =>
  items.map((row) => ({
    value: textId(row[id] ?? row.id),
    label: textId(row[name] ?? row.name ?? row[id] ?? row.id),
  }))
const gatewayOptions = computed(() => options(gateways.value, 'gatewayId', 'gatewayName'))
const productOptions = computed(() => options(products.value, 'productId', 'productName'))
const deviceOptions = computed(() => options(devices.value, 'deviceId', 'deviceName'))
const groupOptions = computed(() => groups.value.map(pointGroupOption).filter(group => group.value))
const displayed = computed(() =>
  rows.value.map((point) => ({ ...point, ...data.readings[point.id] })),
)
const columns = computed(() => [
  {
    title: '选择',
    key: 'select',
    width: 58,
    render: (row: DataPoint) =>
      h(NRadio, {
        checked: selected.value?.id === row.id,
        'aria-label': '选择点位 ' + row.name,
        onUpdateChecked: () => (selected.value = row),
      }),
  },
  { title: 'IO 号', key: 'pointNum', width: 110, ellipsis: { tooltip: true } },
  { title: '点位名称', key: 'name', minWidth: 140, ellipsis: { tooltip: true } },
  { title: '点位 ID', key: 'id', minWidth: 170, ellipsis: { tooltip: true } },
  { title: '描述', key: 'description', minWidth: 130, ellipsis: { tooltip: true } },
  {
    title: '当前值',
    key: 'value',
    width: 105,
    render: (row: DataPoint) => (row.value === null ? '—' : String(row.value)),
  },
])
function rowProps(row: DataPoint) {
  return {
    onClick: () => {
      selected.value = row
    },
    style: 'cursor:pointer',
  }
}
async function loadCatalogs() {
  const epoch = ++catalogEpoch
  error.value = ''
  const targets = [
    [gateways, '/gateway/list'],
    [products, '/product/list'],
    [groups, '/pointGroup/list'],
  ] as const
  const results = await Promise.allSettled(
    targets.map(async ([target, path]) => {
      const result = await data.api.all(path)
      if (epoch === catalogEpoch && props.show) target.value = result
    }),
  )
  if (epoch !== catalogEpoch || !props.show) return
  const failure = results.find((result) => result.status === 'rejected')
  if (failure?.status === 'rejected')
    error.value = String(failure.reason?.message || '点位目录读取失败')
}
async function loadDevices() {
  const epoch = ++queryEpoch
  busy.value = true
  error.value = ''
  try {
    const result = await data.api.all(
      '/device/list',
      productId.value ? { productId: productId.value } : {},
    )
    if (epoch !== queryEpoch || !props.show) return
    devices.value = result
    rows.value = []
    total.value = 0
  } catch (cause) {
    if (epoch === queryEpoch) error.value = (cause as Error).message
  } finally {
    if (epoch === queryEpoch) busy.value = false
  }
}
async function query() {
  const epoch = ++queryEpoch
  rows.value = []
  selected.value = undefined
  total.value = 0
  error.value = ''
  busy.value = false
  data.releaseGatewayScope(scope)
  if (
    (mode.value === 'gateway' && !gatewayId.value) ||
    (mode.value === 'group' && !groupId.value) ||
    (mode.value === 'device' && !deviceId.value)
  )
    return
  busy.value = true
  try {
    let points: DataPoint[] = []
    let count = 0
    if (mode.value === 'device') {
      const device = devices.value.find((row) => textId(row.deviceId ?? row.id) === deviceId.value)
      const all = device ? devicePoints(device) : []
      const filtered = all.filter((point) =>
        (point.name + ' ' + point.id + ' ' + point.pointNum)
          .toLowerCase()
          .includes(keyword.value.toLowerCase()),
      )
      count = filtered.length
      points = filtered.slice((page.value - 1) * 20, page.value * 20)
    } else {
      const params: Record<string, string | number> = {}
      if (mode.value === 'gateway') params.gatewayId = gatewayId.value!
      if (mode.value === 'group') params.pointGroupId = groupId.value!
      if (keyword.value.trim()) params.pointName = keyword.value.trim()
      const result = await data.api.list(
        mode.value === 'group' ? '/point/getPointByGroupIdPage' : '/point/list',
        params,
        page.value,
        20,
      )
      points = result.rows
        .map((row) =>
          normalizePoint(row, {
            gatewayId: mode.value === 'gateway' ? gatewayId.value! : undefined,
          }),
        )
        .filter((p): p is DataPoint => !!p)
      count = result.total
    }
    if (epoch !== queryEpoch || !props.show) return
    rows.value = points
    total.value = count
    data.registerPoints(points)
    selected.value = points.find((point) => point.id === props.selectedId)
    data.setGatewayScope(scope, [...new Set(points.map((point) => point.gatewayId || ''))])
    void data.refreshValues(points.map((point) => point.id))
  } catch (cause) {
    if (epoch === queryEpoch) error.value = (cause as Error).message
  } finally {
    if (epoch === queryEpoch) busy.value = false
  }
}
function resetQuery() {
  page.value = 1
  void query()
}
watch([mode, gatewayId, deviceId, groupId], resetQuery)
watch(productId, () => {
  deviceId.value = null
  void loadDevices()
})
watch(mode, (mode) => {
  if (mode === 'device') void loadDevices()
})
watch(
  () => props.show,
  (show) => {
    if (show) {
      gatewayId.value = props.gatewayId || null
      keyword.value = ''
      page.value = 1
      selected.value = undefined
      void loadCatalogs()
      void query()
    } else {
      queryEpoch++
      catalogEpoch++
      busy.value = false
      data.releaseGatewayScope(scope)
    }
  },
)
onBeforeUnmount(() => {
  queryEpoch++
  catalogEpoch++
  data.releaseGatewayScope(scope)
})
const pickerClose = useDraftClose(() => props.show, () => selected.value?.id ?? props.selectedId, () => emit('update:show', false))
function confirm() {
  if (!selected.value) return
  emit('select', selected.value)
  emit('update:show', false)
}
</script>
<template>
  <NModal
    :show="show"
    preset="card"
    title="选择点位"
    class="point-picker-dialog"
    :style="{ width: '960px', maxWidth: 'calc(100vw - 40px)' }"
    @update:show="!$event && pickerClose.requestClose()"
  >
    <div class="point-picker-filters">
      <NSelect
        v-model:value="mode"
        data-testid="point-picker-mode"
        :options="[
          { label: '网关 / 控制器', value: 'gateway' },
          { label: '产品 / 设备', value: 'device' },
          { label: '点位分组', value: 'group' },
          { label: '全部点位', value: 'all' },
        ]"
      />
      <NSelect
        v-if="mode === 'gateway'"
        v-model:value="gatewayId"
        filterable
        :options="gatewayOptions"
        placeholder="选择网关 / 控制器"
        data-testid="point-picker-gateway"
      />
      <template v-if="mode === 'device'">
        <NSelect
          v-model:value="productId"
          clearable
          filterable
          :options="productOptions"
          placeholder="选择产品（可选）"
          data-testid="point-picker-product"
        />
        <NSelect
          v-model:value="deviceId"
          filterable
          :options="deviceOptions"
          placeholder="选择设备"
          data-testid="point-picker-device"
        />
      </template>
      <NSelect
        v-if="mode === 'group'"
        v-model:value="groupId"
        filterable
        :options="groupOptions"
        placeholder="选择点位分组"
        data-testid="point-picker-group"
      />
      <NInput
        v-model:value="keyword"
        :input-props="{ 'aria-label': '搜索点位' }"
        placeholder="搜索点位名称"
        clearable
        @keyup.enter="resetQuery"
      />
      <NButton :loading="busy" @click="resetQuery">查询</NButton>
    </div>
    <NAlert v-if="error || data.apiError" type="error" :show-icon="false">{{
      error || data.apiError
    }}</NAlert>
    <NDataTable
      :columns="columns"
      :data="displayed"
      :row-key="(row: DataPoint) => row.id"
      :row-props="rowProps"
      :loading="busy"
      :max-height="390"
      :min-height="220"
      :scroll-x="713"
      size="small"
    />
    <div class="point-picker-footer">
      <span>共 {{ total }} 个点位</span
      ><NPagination v-model:page="page" :page-size="20" :item-count="total" @update:page="query" />
    </div>
    <template #footer
      ><div class="connection-actions">
        <NButton @click="pickerClose.requestClose">取消</NButton
        ><NButton type="primary" :disabled="!selected" @click="confirm">使用点位</NButton>
      </div></template
    >
  </NModal>
</template>
