<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch } from 'vue'
import {
  NConfigProvider,
  darkTheme,
  zhCN,
  dateZhCN,
  NInput,
  NInputNumber,
  NSelect,
  NRadioGroup,
  NRadio,
  NCheckboxGroup,
  NCheckbox,
  NSwitch,
  NSlider,
  NDatePicker,
  NTimePicker,
  NColorPicker,
  NButton,
  NCard,
  NTabs,
  NTabPane,
  NProgress,
} from 'naive-ui'
import type { WidgetConfig } from '../core/widgets'
import { cardSurfaceStyle } from '../core/card'
import type { MenuContext } from '../core/menu'
import MenuWidget from './MenuWidget.vue'
import type { PointBinding, PointValue } from '../core/types'
import { useDataSourceStore } from '../stores/data-source'
import { running } from '../core/point-protocol'
import type { Trigger } from '../core/behaviors'
const VideoWidget = defineAsyncComponent(() => import('./VideoWidget.vue'))
const TableWidget = defineAsyncComponent(() => import('./TableWidget.vue'))
const ChartWidget = defineAsyncComponent(() => import('./ChartWidget.vue'))
const ModelWidget = defineAsyncComponent(() => import('./ModelWidget.vue'))
const props = defineProps<{
  config: WidgetConfig
  navigation?: MenuContext
  binding?: PointBinding
  dark: boolean
  preview: boolean
  renderScale?: number
  fontSize: number
  id: string
}>()
const emit = defineEmits<{ interaction: [trigger: Trigger, value?: unknown]; navigate: [id: string] }>()
const value = ref<WidgetConfig['value']>('')
const activeTab = ref('')
const clicked = ref(false)
const dataSource = useDataSourceStore()
const command = ref('')
const commandFailed = ref(false)
let lastSubmitted: string | undefined
const editing = ref(false)
const inputDirty = ref(false)
const disabled = computed(
  () =>
    props.config.disabled ||
    (props.binding?.source === 'mqtt' &&
      (props.binding.access !== 'readwrite' ||
        dataSource.config.mode !== 'mqtt' ||
        dataSource.status !== 'connected' ||
        dataSource.pending.has(props.binding.pointId))),
)
async function submit(next: unknown = value.value, button = false) {
  if (!props.preview || disabled.value) return
  const textInput = ['input', 'textarea', 'password', 'number'].includes(props.config.kind)
  if (textInput && !inputDirty.value) return
  if (textInput) inputDirty.value = false
  const signature = JSON.stringify(next)
  if (!button && signature === lastSubmitted) return
  lastSubmitted = signature
  if (!button) emit('interaction', 'change', next)
  if (props.binding?.source !== 'mqtt' || props.binding.access !== 'readwrite') return
  if (next === null || next === undefined || Array.isArray(next)) return
  command.value = '正在下发…'
  commandFailed.value = false
  try {
    await dataSource.write(props.binding, next as PointValue, button)
    command.value = '已下发，等待反馈'
  } catch (cause) {
    lastSubmitted = undefined
    commandFailed.value = true
    command.value = (cause as Error).message
  }
}
watch(
  () => props.preview,
  () => {
    lastSubmitted = undefined
    inputDirty.value = false
    editing.value = false
    command.value = ''
  },
)

watch(
  [() => props.preview, () => props.config.kind, () => JSON.stringify(props.config.value)],
  () => {
    if (editing.value && props.preview) return
    lastSubmitted = undefined
    value.value = structuredClone(props.config.value)
    activeTab.value = props.config.tabs[0]?.key ?? ''
    clicked.value = false
  },
  { immediate: true },
)
watch(
  () => props.config.tabs,
  (tabs) => {
    if (!tabs.some((t) => t.key === activeTab.value)) activeTab.value = tabs[0]?.key ?? ''
  },
)
const dark = computed(() =>
  props.config.theme === 'canvas' ? props.dark : props.config.theme === 'dark',
)
const cardStyle = computed(() => props.config.kind === 'card' ? cardSurfaceStyle(props.config.card, dark.value) : undefined)
const theme = computed(() => ({
  common: {
    primaryColor: props.config.color,
    primaryColorHover: props.config.color,
    fontSize: props.fontSize + 'px',
    borderRadius: '6px',
    ...(dark.value
      ? {
          bodyColor: '#1e2735',
          cardColor: '#1e2735',
          inputColor: '#151e2a',
          borderColor: '#354357',
          textColor1: '#dce5f3',
          textColor2: '#b7c5da',
          textColor3: '#899bb5',
        }
      : {}),
  },
}))
const text = computed({ get: () => String(value.value ?? ''), set: (v) => (value.value = v) })
const number = computed({
  get: () => Number(value.value) || 0,
  set: (v) => (value.value = v ?? props.config.min),
})
const choices = computed({
  get: () => (Array.isArray(value.value) ? value.value : []),
  set: (v) => (value.value = v),
})
const dateValue = computed({
  get: () => (typeof value.value === 'number' ? value.value : null),
  set: (v: number | null) => (value.value = v ?? ''),
})
const percent = computed(() => Math.max(0, Math.min(100, Number(value.value) || 0)))
const selectOptions = computed(() =>
  props.config.options.map((o) => ({ label: o.label, value: o.value })),
)
function action() {
  if (!props.preview || disabled.value) return
  if (props.binding?.source === 'mqtt') {
    void submit(value.value, true)
    return
  }
  clicked.value = !clicked.value
}
function interaction(trigger: Trigger) {
  if (props.preview && !disabled.value) emit('interaction', trigger, value.value)
}
function tabChanged(next: string) {
  if (props.preview && !disabled.value) emit('interaction', 'change', next)
}
function finishInput() {
  editing.value = false
  void submit()
}
function switchChanged(next: boolean) {
  value.value = next
  void submit(next)
}
</script>
<template>
  <NConfigProvider
    class="studio-widget"
    :class="{
      'widget-dark': dark,
      'widget-statistic-card': config.kind === 'statistic',
      'widget-container-card': config.kind === 'card',
      'widget-card-editing': config.kind === 'card' && !preview,
      'widget-video': config.kind === 'video',
      'widget-menu': config.kind === 'menu',
      'widget-form': ![
        'menu',
        'video',
        'model3d',
        'chart',
        'card',
        'tabs',
        'table',
        'statistic',
        'list',
      ].includes(config.kind),
    }"
    :theme="dark ? darkTheme : null"
    :style="cardStyle"
    :theme-overrides="theme"
    :locale="zhCN"
    :date-locale="dateZhCN"
    :data-widget-kind="config.kind"
    :data-widget-id="id"
    @click="interaction('click')"
    @dblclick="interaction('dblclick')"
    @mouseenter="interaction('enter')"
    @mouseleave="interaction('leave')"
    @mousedown.stop
    @keydown.stop
    @wheel.stop
  >
    <div class="widget-content">
      <MenuWidget v-if="config.kind === 'menu'" :config="config" :preview="preview" :navigation="navigation" @navigate="emit('navigate', $event)" />
      <VideoWidget v-else-if="config.kind === 'video'" :config="config" :preview="preview" />
      <template v-else-if="config.kind === 'model3d'">
        <ModelWidget :config="config" :dark="dark" :preview="preview" :render-scale="renderScale" />
      </template>
      <template v-else-if="config.kind === 'chart'">
        <div class="widget-heading">{{ config.title }}</div>
        <ChartWidget :config="config" :dark="dark" :preview="preview" />
      </template>
      <NCard
        v-else-if="config.kind === 'card'"
        :title="config.title"
        size="small"
        class="widget-card"
      >
        <div v-if="config.content" class="widget-copy">{{ config.content }}</div>
      </NCard>
      <template v-else-if="config.kind === 'tabs'">
        <div v-if="config.title" class="widget-heading">{{ config.title }}</div>
        <NTabs
          v-model:value="activeTab"
          type="line"
          :animated="false"
          class="widget-tabs"
          @update:value="tabChanged"
        >
          <NTabPane
            v-for="tab in config.tabs"
            :key="tab.key"
            :name="tab.key"
            :tab="tab.label"
            :disabled="disabled"
          >
            <div class="widget-copy">{{ tab.content }}</div>
          </NTabPane>
        </NTabs>
      </template>
      <TableWidget v-else-if="config.kind === 'table'" :config="config" :preview="preview" />
      <template v-else-if="config.kind === 'statistic'">
        <div class="widget-heading">{{ config.title }}</div>
        <div class="widget-statistic" :style="{ color: config.color }">
          {{ value }}<small>{{ config.unit }}</small>
        </div>
        <div class="widget-muted">{{ config.content }}</div>
      </template>
      <template v-else-if="config.kind === 'list'">
        <div class="widget-heading">{{ config.title }}</div>
        <ul class="widget-list">
          <li v-for="item in config.options" :key="item.value">
            <span>{{ item.label }}</span
            ><small>{{ item.value }}</small>
          </li>
        </ul>
      </template>
      <NButton
        v-else-if="config.kind === 'button'"
        type="primary"
        block
        :disabled="disabled"
        @click="action"
      >
        {{ clicked ? config.content || '已触发' : config.title }}
      </NButton>
      <template v-else>
        <NInput
          v-if="['input', 'textarea', 'password'].includes(config.kind)"
          v-model:value="text"
          :readonly="!preview"
          :type="
            config.kind === 'textarea'
              ? 'textarea'
              : config.kind === 'password'
              ? 'password'
              : 'text'
          "
          :placeholder="config.placeholder"
          :disabled="disabled"
          :input-props="{ 'aria-label': config.title }"
          :rows="3"
          @focus="editing = true"
          @update:value="inputDirty = true"
          @blur="finishInput"
          @keyup.enter="config.kind !== 'textarea' && submit()"
        />
        <NInputNumber
          v-else-if="config.kind === 'number'"
          v-model:value="number"
          :readonly="!preview"
          :min="config.min"
          :max="config.max"
          :step="config.step"
          :disabled="disabled"
          :input-props="{ 'aria-label': config.title }"
          @focus="editing = true"
          @update:value="inputDirty = true"
          @blur="finishInput"
          @keyup.enter="submit()"
        />
        <NSelect
          v-else-if="config.kind === 'select'"
          @update:value="submit($event)"
          v-model:value="text"
          :options="selectOptions"
          :placeholder="config.placeholder"
          :disabled="disabled"
          :to="false"
        />
        <NSelect
          v-else-if="config.kind === 'multiselect'"
          @update:value="submit($event)"
          v-model:value="choices"
          :options="selectOptions"
          multiple
          :placeholder="config.placeholder"
          :disabled="disabled"
          :to="false"
        />
        <NRadioGroup
          v-else-if="config.kind === 'radio'"
          v-model:value="text"
          :disabled="disabled"
          class="widget-choices"
          @update:value="submit($event)"
        >
          <NRadio v-for="item in config.options" :key="item.value" :value="item.value">{{
            item.label
          }}</NRadio>
        </NRadioGroup>
        <NCheckboxGroup
          v-else-if="config.kind === 'checkbox'"
          @update:value="submit($event)"
          v-model:value="choices"
          :disabled="disabled"
          class="widget-choices"
        >
          <NCheckbox v-for="item in config.options" :key="item.value" :value="item.value">{{
            item.label
          }}</NCheckbox>
        </NCheckboxGroup>
        <NSwitch
          v-else-if="config.kind === 'switch'"
          :value="running(Array.isArray(value) ? null : value)"
          :disabled="disabled"
          :aria-label="config.title"
          @update:value="switchChanged"
        />
        <NSlider
          v-else-if="config.kind === 'slider'"
          @dragend="submit()"
          @keyup="submit()"
          v-model:value="number"
          :min="config.min"
          :max="config.max"
          :step="config.step"
          :disabled="disabled"
        />
        <NDatePicker
          v-else-if="config.kind === 'date' || config.kind === 'datetime'"
          @update:value="submit($event)"
          v-model:value="dateValue"
          :type="config.kind === 'datetime' ? 'datetime' : 'date'"
          :format="config.kind === 'datetime' ? 'yyyy-MM-dd HH:mm:ss' : 'yyyy-MM-dd'"
          :placeholder="config.kind === 'datetime' ? config.placeholder : undefined"
          clearable
          :disabled="disabled"
          :to="false"
        />
        <NTimePicker
          v-else-if="config.kind === 'time'"
          @update:value="submit($event)"
          v-model:value="dateValue"
          clearable
          :disabled="disabled"
          :to="false"
        />
        <NColorPicker
          v-else-if="config.kind === 'color'"
          @complete="submit($event)"
          v-model:value="text"
          :show-alpha="false"
          :disabled="disabled"
          :to="false"
        />
        <NProgress
          v-else-if="config.kind === 'progress'"
          type="line"
          :percentage="percent"
          :color="config.color"
          :height="12"
        />
      </template>
      <div
        v-if="command && commandFailed"
        class="widget-command"
        :class="{ 'is-error': commandFailed }"
        role="status"
      >
        {{ command }}
      </div>
    </div>
  </NConfigProvider>
</template>
