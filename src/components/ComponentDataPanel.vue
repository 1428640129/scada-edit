<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { NInput, NButton, NAlert, useMessage } from 'naive-ui'
import VideoProperties from './VideoProperties.vue'
import MenuProperties from './MenuProperties.vue'
import ChartProperties from './ChartProperties.vue'
import TableProperties from './TableProperties.vue'
import PointBindingPanel from './PointBindingPanel.vue'
import AppIcon from './AppIcon.vue'
import { parseWidget } from '../core/widgets'
import type { StudioPen } from '../core/types'
const props = defineProps<{ pen: StudioPen; pages?: { id: string; name: string }[] }>()
const emit = defineEmits<{ update: [patch: Partial<StudioPen>] }>()
const message = useMessage()
const draft = ref(''),
  error = ref('')
const widget = computed(() => props.pen.widget)
const supportsBinding = computed(
  () =>
    !widget.value ||
    (!['menu', 'video', 'model3d', 'table', 'tabs', 'card', 'list'].includes(widget.value.kind) &&
      !(widget.value.kind === 'chart' && widget.value.chartSource?.source && widget.value.chartSource.source !== 'static')),
)
const data = computed(() => {
  const w = widget.value
  if (!w) return { text: props.pen.text ?? '' }
  if (w.kind === 'chart') return w.chartData
  if (w.kind === 'table')
    return {
      columns: w.columns,
      rows: w.rows,
      tableCells: w.tableCells,
      tablePointMode: w.tablePointMode,
    }
  if (w.kind === 'tabs') return w.tabs
  if (w.kind === 'card' || w.kind === 'button') return { title: w.title, content: w.content }
  if (['select', 'multiselect', 'radio', 'checkbox', 'list'].includes(w.kind))
    return { value: w.value, options: w.options }
  return { value: w.value }
})
watch(
  () => [props.pen.id, JSON.stringify(data.value)],
  () => {
    draft.value = JSON.stringify(data.value, null, 2)
    error.value = ''
  },
  { immediate: true },
)
function apply() {
  try {
    if (draft.value.length > 200000) throw new Error('单个组件的数据不能超过 200 KB')
    const raw = JSON.parse(draft.value),
      w = widget.value
    if (!w) {
      if (!raw || typeof raw.text !== 'string') throw new Error('请填写包含 text 字符串的数据对象')
      emit('update', { text: raw.text })
    } else {
      let patch: Record<string, unknown>
      if (w.kind === 'chart') patch = { chartData: raw }
      else if (w.kind === 'tabs') patch = { tabs: raw }
      else {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('请填写数据对象')
        const fields =
          w.kind === 'table'
            ? ['columns', 'rows', 'tableCells', 'tablePointMode']
            : ['card', 'button'].includes(w.kind)
            ? ['title', 'content']
            : ['value', 'options']
        patch = Object.fromEntries(fields.filter((key) => key in raw).map((key) => [key, raw[key]]))
      }
      emit('update', { widget: parseWidget({ ...w, ...patch }) })
    }
    error.value = ''
    message.success('应用成功')
  } catch (cause) {
    error.value = (cause as Error).message
  }
}
</script>
<template>
  <MenuProperties v-if="widget?.kind === 'menu'" class="property-section" :widget="widget" :pages="pages" @update="emit('update', { widget: $event })" />
  <VideoProperties
    v-if="widget?.kind === 'video'"
    :key="pen.id"
    :widget="widget"
    @update="emit('update', { widget: $event })"
  />
  <TableProperties
    v-if="widget?.kind === 'table'"
    :key="pen.id"
    :widget="widget"
    @update="emit('update', { widget: $event })"
  />
  <ChartProperties v-if="widget?.kind === 'chart'" :key="pen.id" :widget="widget" @update="emit('update', { widget: $event })" />
  <PointBindingPanel
    v-if="supportsBinding"
    :pen="pen"
    @update="emit('update', { binding: $event })"
  />
  <component
    :is="widget?.kind === 'table' || widget?.kind === 'chart' ? 'details' : 'section'"
    v-if="widget?.kind !== 'model3d' && widget?.kind !== 'video' && widget?.kind !== 'menu'"
    class="property-section behavior-panel"
    :class="{ 'table-advanced-data': widget?.kind === 'table' || widget?.kind === 'chart' }"
  >
    <summary v-if="widget?.kind === 'table' || widget?.kind === 'chart'">
      <AppIcon name="file" :size="14" /><span>高级数据</span><small>JSON</small
      ><AppIcon name="select" :size="14" />
    </summary>
    <div v-else class="section-label">
      静态数据
      <span>JSON</span>
    </div>
    <p class="muted-description">
      {{
        widget?.kind === 'chart'
          ? 'categories 为分类，series 为数列；points 为散点，nodes / links 为关系数据。'
          : widget?.kind === 'table'
          ? 'columns 定义表头，rows 是行数据，行字段应与表头 key 对应。'
          : '这里设置组件的设计默认值。绑定点位后，预览时使用实时数据。'
      }}
    </p>
    <NInput
      v-model:value="draft"
      type="textarea"
      :autosize="{ minRows: 8, maxRows: 22 }"
      :input-props="{ 'aria-label': '组件数据 JSON', spellcheck: false }"
    />
    <NAlert v-if="error" type="error" :show-icon="false" class="behavior-error">{{ error }}</NAlert>
    <NButton type="primary" block class="behavior-play" @click="apply">应用数据</NButton>
  </component>
  <section v-else-if="widget?.kind === 'model3d'" class="property-section">
    <p class="muted-description">三维模型的外观和视角在“设计”页配置。</p>
  </section>
</template>
<style scoped>
.table-advanced-data {
  padding: 14px 18px;
}
.table-advanced-data > summary {
  display: flex;
  align-items: center;
  gap: 7px;
  list-style: none;
  cursor: pointer;
  color: var(--studio-secondary, #78869c);
  font-size: 11px;
}
.table-advanced-data > summary::-webkit-details-marker {
  display: none;
}
.table-advanced-data > summary > span {
  flex: 1;
}
.table-advanced-data > summary small {
  font-size: 10px;
  color: var(--studio-muted, #9aa7bb);
}
.table-advanced-data > summary > svg:last-child {
  transition: transform 0.15s;
}
.table-advanced-data[open] > summary > svg:last-child {
  transform: rotate(180deg);
}
.table-advanced-data .muted-description {
  font-size: 11px;
  line-height: 1.6;
  margin: 12px 0;
}
</style>
