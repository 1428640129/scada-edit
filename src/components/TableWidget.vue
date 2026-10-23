<script setup lang="ts">
import { computed, h, onBeforeUnmount, reactive, ref, watch, type VNode } from 'vue'
import { NButton, NDataTable, NInput, NSelect, type DataTableColumns } from 'naive-ui'
import type { WidgetConfig } from '../core/widgets'
import type { PointValue } from '../core/types'
import {
  effectiveTableDisplay,
  tableBinding,
  tableDisplay,
  imageUrl,
  type TableColumn,
} from '../core/table'
import { isRecord } from '../core/point-protocol'
import { useDataSourceStore } from '../stores/data-source'
const props = defineProps<{ config: WidgetConfig; preview: boolean }>()
const data = useDataSourceStore()
const page = ref(1),
  command = ref(''),
  commandFailed = ref(false)
const urls = ref<Record<string, string>>({})
const drafts = reactive<Record<string, string>>({}),
  dirty = new Set<string>()
const scope = Symbol('table-points')
let imageEpoch = 0
const rows = computed(() => props.config.rows.map((row, index) => ({ ...row, __row: index })))
const bindings = computed(() => {
  const start =
    props.config.tablePagination === false ? 0 : (page.value - 1) * props.config.pageSize
  const end =
    props.config.tablePagination === false
      ? props.config.rows.length
      : start + props.config.pageSize
  return props.config.rows.slice(start, end).flatMap((_, index) =>
    props.config.columns.flatMap((column) => {
      const binding = tableBinding(props.config, start + index, column.key)
      return binding ? [binding] : []
    }),
  )
})
watch(
  () => props.preview,
  () => {
    page.value = 1
    command.value = ''
    dirty.clear()
    for (const key of Object.keys(drafts)) delete drafts[key]
  },
)
watch(
  () => [props.config.rows.length, props.config.pageSize],
  () => {
    page.value = Math.min(
      page.value,
      Math.max(1, Math.ceil(props.config.rows.length / props.config.pageSize)),
    )
  },
)
watch(
  [
    () => props.preview,
    () => JSON.stringify(bindings.value),
    () => data.config.mode,
    () => data.config.apiBase,
  ],
  (_, __, onCleanup) => {
    data.releaseGatewayScope(scope)
    if (!props.preview || data.config.mode !== 'mqtt') return
    const current = bindings.value.filter((binding) => binding.source === 'mqtt')
    data.registerBindings(current)
    data.setGatewayScope(
      scope,
      current.map((binding) => binding.gatewayId || ''),
    )
    let active = true,
      busy = false
    const refresh = async () => {
      if (!active || busy || !current.length) return
      busy = true
      try {
        await data.refreshValues(current.map((binding) => binding.pointId))
      } finally {
        busy = false
      }
    }
    void refresh()
    const timer = window.setInterval(refresh, 6000)
    onCleanup(() => {
      active = false
      window.clearInterval(timer)
      data.releaseGatewayScope(scope)
    })
  },
  { immediate: true },
)
watch(
  () => JSON.stringify([props.config.columns, props.config.tableCells]),
  async () => {
    const epoch = ++imageEpoch
    const ids = [
      ...new Set(
        [...props.config.columns, ...(props.config.tableCells || [])]
          .flatMap((c) => (c.imageMappings || []).map((m) => m.ossId || ''))
          .filter(Boolean),
      ),
    ]
    if (!ids.length) return
    try {
      const response = await data.api.request(
        '/resource/oss/listByIds/' + ids.map(encodeURIComponent).join(','),
      )
      if (epoch !== imageEpoch) return
      const list = isRecord(response) ? response.data ?? response.rows : response
      if (Array.isArray(list))
        for (const item of list.filter(isRecord)) {
          const url = imageUrl(item.url ?? item.ossIdUrl ?? item.previewUrl)
          if (url) urls.value = { ...urls.value, [String(item.ossId ?? item.id)]: url }
        }
    } catch {
      /* 有缩略图时继续显示缩略图。 */
    }
  },
  { immediate: true },
)
onBeforeUnmount(() => {
  imageEpoch++
  data.releaseGatewayScope(scope)
})
function rawValue(row: number, column: TableColumn): PointValue {
  const binding = tableBinding(props.config, row, column.key)
  if (props.preview && binding && (binding.source || 'demo') === data.config.mode) {
    if (binding.source === 'mqtt')
      return data.readings[binding.pointId]?.value ?? props.config.rows[row]?.[column.key] ?? null
    return (
      data.points.find((point) => point.id === binding.pointId)?.value ??
      props.config.rows[row]?.[column.key] ??
      null
    )
  }
  return props.config.rows[row]?.[column.key] ?? null
}
function cellKey(row: number, column: TableColumn) {
  return JSON.stringify([row, column.key])
}
async function write(row: number, column: TableColumn, value: PointValue, button = false) {
  const binding = tableBinding(props.config, row, column.key)
  const output = effectiveTableDisplay(props.config, row, column).clickOutput
  if (!props.preview || !binding || !output) return
  command.value = '正在下发…'
  commandFailed.value = false
  try {
    const selected = output.dispatchType === 'switch' ? output.options?.[0] : undefined
    await data.write(
      {
        ...binding,
        access: 'readwrite',
        action: selected ? 'custom' : output.action || 'toggle',
        controlValue: selected?.value ?? output.controlValue,
        writeSign: output.computeSign,
        writeFactor: output.scalingFactor,
      },
      value,
      button,
    )
    command.value = '已下发，等待设备反馈'
    return true
  } catch (cause) {
    command.value = (cause as Error).message
    commandFailed.value = true
    return false
  }
}
// 单元格下发独立于表格的点击事件，避免误触发整表隐藏、跳转等行为。
function commandCell(control: VNode) {
  const stop = (event: MouseEvent) => event.stopPropagation()
  return h('div', { onClick: stop, onDblclick: stop }, [control])
}
function renderCell(row: number, column: TableColumn) {
  const binding = tableBinding(props.config, row, column.key),
    config = effectiveTableDisplay(props.config, row, column)
  const value = rawValue(row, column)
  if (!props.preview && binding) return h('span', binding.pointId)
  const display = tableDisplay(value, config, urls.value)
  const content = () =>
    display.image
      ? h('img', {
          src: display.image,
          alt: column.title,
          draggable: false,
          style: {
            width: `${config.imageWidth ?? 24}px`,
            height: `${config.imageHeight ?? 24}px`,
            objectFit: 'contain',
          },
        })
      : h('span', display.text)
  const output = config.clickOutput
  const kind = output?.dispatchType || (output?.action ? 'switch' : '')
  if (!props.preview || !binding || !kind) return content()
  const disabled =
    props.config.disabled ||
    binding.source !== 'mqtt' ||
    data.config.mode !== 'mqtt' ||
    data.status !== 'connected' ||
    data.pending.has(binding.pointId)
  const label = `第${row + 1}行${column.title}`
  if (kind === 'analog') {
    const key = cellKey(row, column)
    const submit = async () => {
      if (disabled || !dirty.has(key)) return
      const submitted = drafts[key] ?? ''
      if (!submitted.trim()) return
      dirty.delete(key)
      if (!(await write(row, column, submitted))) dirty.add(key)
      else if (drafts[key] === submitted && !dirty.has(key)) delete drafts[key]
    }
    return commandCell(
      h(NInput, {
        value: drafts[key] ?? String(value ?? ''),
        disabled,
        size: 'small',
        inputProps: { 'aria-label': '下发' + label },
        'onUpdate:value': (value: string) => {
          drafts[key] = value
          dirty.add(key)
        },
        onBlur: submit,
        onKeyup: (event: KeyboardEvent) => {
          if (event.key === 'Enter') void submit()
        },
      }),
    )
  }
  if (kind === 'multi') {
    const options = output?.options?.length
      ? output.options
      : (config.imageMappings || []).map((mapping) => ({
          label: mapping.label || mapping.value,
          value: mapping.value,
        }))
    return commandCell(
      h(NSelect, {
        value: String(value ?? ''),
        options,
        disabled: disabled || !options.length,
        size: 'small',
        placeholder: '选择下发',
        to: false,
        'aria-label': '下发' + label,
        'onUpdate:value': (next: string) => void write(row, column, next),
      }),
    )
  }
  return commandCell(
    h(
      NButton,
      {
        disabled,
        size: 'small',
        quaternary: true,
        'aria-label': '切换' + label,
        onClick: () => void write(row, column, value, true),
      },
      { default: content },
    ),
  )
}
const columns = computed<DataTableColumns<Record<string, unknown>>>(() =>
  props.config.columns.map((column) => ({
    key: column.key,
    title: column.title,
    width: column.width,
    align: column.align || 'center',
    render: (row) => renderCell(Number(row.__row), column),
  })),
)
</script>
<template>
  <div class="widget-heading">
    {{ config.title }}<small>{{ config.rows.length }} 条记录</small>
  </div>
  <NDataTable
    :columns="columns"
    :data="rows"
    :row-key="(row) => Number(row.__row)"
    :striped="config.striped"
    bordered
    size="small"
    :pagination="
      config.tablePagination !== false && config.rows.length > config.pageSize
        ? {
            page,
            pageSize: config.pageSize,
            simple: true,
            onChange: (value: number) => (page = value),
          }
        : false
    "
    class="widget-table"
  />
  <p v-if="command && commandFailed" role="status" class="widget-command" :class="{ 'is-error': commandFailed }">
    {{ command }}
  </p>
</template>
