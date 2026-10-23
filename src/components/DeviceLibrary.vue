<script setup lang="ts">
import { computed, ref } from 'vue'
import { NInput } from 'naive-ui'
import { deviceGroups, deviceDrawings } from '../core/devices'
import {
  clearLibraryDragPreview,
  setLibraryDragImage,
  setLibraryDragPreview,
} from '../core/drag-preview'
import AppIcon from './AppIcon.vue'

defineProps<{ disabled: boolean }>()
const emit = defineEmits<{ symbol: [key: string] }>()
const search = ref('')
const expanded = ref<string[]>([])
const query = computed(() => search.value.trim().toLocaleLowerCase())
const groups = computed(() =>
  deviceGroups
    .map((group) => {
      const matchGroup = (group.label + ' ' + group.keywords)
        .toLocaleLowerCase()
        .includes(query.value)
      return {
        ...group,
        items: deviceDrawings.filter(
          (item) =>
            item.group === group.key &&
            (!query.value || matchGroup || item.label.toLocaleLowerCase().includes(query.value)),
        ),
      }
    })
    .filter((group) => group.items.length),
)
const allExpanded = computed(() => groups.value.every((g) => expanded.value.includes(g.key)))
function toggle(key: string) {
  expanded.value = expanded.value.includes(key)
    ? expanded.value.filter((item) => item !== key)
    : [...expanded.value, key]
}
function toggleAll() {
  expanded.value = allExpanded.value ? [] : groups.value.map((g) => g.key)
}
function drag(event: DragEvent, key: string) {
  const device = deviceDrawings.find((item) => item.key === key)
  event.dataTransfer?.setData('application/x-xutu-symbol', 'device-' + key)
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'copy'
    setLibraryDragPreview({
      kind: 'symbol',
      label: device?.label ?? '设备',
      symbolKey: 'device-' + key,
      fallback: 'shapes',
      width: 120,
      height: 100,
    })
    setLibraryDragImage(event)
  }
}
</script>
<template>
  <div class="resource-library device-library">
    <div class="device-library-caption">
      设备图元 <span>{{ deviceGroups.length }} 个分类</span>
    </div>
    <div class="library-search device-search">
      <NInput
        v-model:value="search"
        placeholder="搜索设备或分类…"
        :input-props="{ 'aria-label': '搜索设备' }"
        clearable
      >
        <template #prefix><AppIcon name="search" :size="16" /></template>
      </NInput>
      <button
        class="device-expand-all"
        :disabled="!!query"
        :aria-label="allExpanded ? '收起全部设备分类' : '展开全部设备分类'"
        :title="query ? '搜索时自动展开匹配分类' : allExpanded ? '收起全部' : '展开全部'"
        @click="toggleAll"
      >
        <AppIcon name="list" :size="18" />
      </button>
    </div>
    <div class="library-scroll">
      <section v-for="group in groups" :key="group.key" class="device-group">
        <button
          class="device-group-heading"
          :aria-label="group.label + '分类'"
          :aria-expanded="!!query || expanded.includes(group.key)"
          @click="toggle(group.key)"
        >
          <AppIcon
            :name="query || expanded.includes(group.key) ? 'select' : 'chevron'"
            :size="15"
          />
          <span>{{ group.label }}</span>
        </button>
        <div v-if="query || expanded.includes(group.key)" class="symbol-grid device-grid">
          <button
            v-for="device in group.items"
            :key="device.key"
            class="symbol-card device-card"
            :disabled="disabled"
            :draggable="!disabled"
            :aria-label="'添加' + device.label"
            @dragstart="disabled ? $event.preventDefault() : drag($event, device.key)"
            @dragend="clearLibraryDragPreview"
            @click="emit('symbol', 'device-' + device.key)"
          >
            <svg
              viewBox="0 0 100 100"
              fill="none"
              stroke="currentColor"
              stroke-width="2.3"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path :d="device.path" />
            </svg>
            <span>{{ device.label }}</span>
          </button>
        </div>
      </section>
      <p v-if="!groups.length" class="muted-description empty-search">
        没有匹配的设备，试试“泵”“暖通”或“电源”。
      </p>
    </div>
    <div class="library-note"><AppIcon name="pointer" :size="13" />拖入画布，或点击添加</div>
  </div>
</template>
