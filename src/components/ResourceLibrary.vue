<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { NInput } from 'naive-ui'
import { symbols } from '../core/symbols'
import {
  clearLibraryDragPreview,
  setLibraryDragImage,
  setLibraryDragPreview,
} from '../core/drag-preview'
import AppIcon from './AppIcon.vue'
import SymbolThumbnail from './SymbolThumbnail.vue'

const props = defineProps<{ disabled: boolean; scope: 'components' | 'charts' }>()
const emit = defineEmits<{ symbol: [key: string] }>()
const search = ref('')
const group = ref('全部')
const chartOnly = computed(() => props.scope === 'charts')
watch(
  () => props.scope,
  () => {
    group.value = '全部'
    search.value = ''
  },
)
const collapsed = ref<string[]>([])
function toggleGroup(name: string) {
  collapsed.value = collapsed.value.includes(name)
    ? collapsed.value.filter((n) => n !== name)
    : [...collapsed.value, name]
}
const categories = ['全部', '常用', '基础', '数据', '表单', '面板', '工艺']
const commonKeys = [
  'text',
  'widget-input',
  'widget-button',
  'widget-switch',
  'widget-card',
  'widget-table',
]
const commonKeySet = new Set(commonKeys)
const librarySymbols = computed(() =>
  symbols.filter(
    (symbol) =>
      !['设备', '3D模型'].includes(symbol.category ?? '') &&
      (chartOnly.value ? symbol.category === '图表' : symbol.category !== '图表'),
  ),
)
const groups = computed(() => {
  const matchingSymbols = librarySymbols.value.filter((symbol) =>
    symbol.label.includes(search.value),
  )
  const showCommon = !chartOnly.value && (group.value === '全部' || group.value === '常用')
  const commonItems = commonKeys.flatMap((key) =>
    matchingSymbols.filter((symbol) => symbol.key === key),
  )
  const otherGroups = [...new Set(librarySymbols.value.map((s) => s.group))]
    .sort((a, b) =>
      chartOnly.value
        ? Number(b === '后台业务图表') - Number(a === '后台业务图表')
        : Number(a === '工艺组件') - Number(b === '工艺组件'),
    )
    .map((name) => ({
      name,
      items: matchingSymbols.filter(
        (s) =>
          s.group === name &&
          (!showCommon || !commonKeySet.has(s.key)) &&
          (group.value === '全部' ||
            (s.category ?? s.group.replace('图形', '').replace('组件', '')) === group.value),
      ),
    }))
    .filter((g) => g.items.length)
  return showCommon && commonItems.length
    ? [{ name: '常用组件', items: commonItems }, ...otherGroups]
    : otherGroups
})
function drag(event: DragEvent, key: string) {
  if (props.disabled) {
    event.preventDefault()
    return
  }
  const symbol = symbols.find((item) => item.key === key)
  event.dataTransfer?.setData('application/x-xutu-symbol', key)
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'copy'
    setLibraryDragPreview({
      kind: 'symbol',
      label: symbol?.label ?? '组件',
      symbolKey: key,
      fallback: symbol?.icon ?? 'shapes',
      width: Number(symbol?.pen.width) || 120,
      height: Number(symbol?.pen.height) || 90,
    })
    setLibraryDragImage(event)
  }
}
</script>
<template>
  <div class="resource-library">
    <div class="library-search">
      <NInput
        v-model:value="search"
        :placeholder="chartOnly ? '搜索图表…' : '搜索组件…'"
        :input-props="{ 'aria-label': '搜索资源' }"
        clearable
      >
        <template #prefix><AppIcon name="search" :size="16" /></template>
      </NInput>
    </div>
    <div v-if="!chartOnly" class="category-filters">
      <button
        v-for="category in categories"
        :key="category"
        :class="{ active: group === category }"
        @click="group = category"
      >
        {{ category.replace('图形', '').replace('组件', '') }}
      </button>
    </div>
    <div class="library-scroll">
      <section v-for="item in groups" :key="item.name" class="symbol-group">
        <button
          class="section-label symbol-group-toggle"
          :aria-expanded="!collapsed.includes(item.name)"
          @click="toggleGroup(item.name)"
        >
          <span>
            <AppIcon :name="collapsed.includes(item.name) ? 'chevron' : 'select'" :size="13" />{{
              item.name
            }}
          </span>
        </button>
        <div v-show="!collapsed.includes(item.name)" class="symbol-grid">
          <button
            v-for="symbol in item.items"
            :key="symbol.key"
            class="symbol-card"
            :disabled="disabled"
            :draggable="!disabled"
            :aria-label="'添加' + symbol.label"
            @dragstart="drag($event, symbol.key)"
            @dragend="clearLibraryDragPreview"
            @click="emit('symbol', symbol.key)"
          >
            <div class="symbol-icon" :class="{ industrial: symbol.group === '工艺组件' }">
              <SymbolThumbnail :symbol-key="symbol.key" :fallback="symbol.icon" />
            </div>
            <span>{{ symbol.label }}</span>
          </button>
        </div>
      </section>
      <p v-if="!groups.length" class="muted-description empty-search">
        {{ chartOnly ? '没有匹配的图表' : '没有匹配的组件' }}
      </p>
    </div>
    <div class="library-note">
      <AppIcon name="pointer" :size="15" /><span>拖入画布，或点击添加</span>
    </div>
  </div>
</template>
