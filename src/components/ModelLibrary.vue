<script setup lang="ts">
import { computed, ref } from 'vue'
import { NInput } from 'naive-ui'
import { modelCatalog } from '../core/model-catalog'
import {
  clearLibraryDragPreview,
  setLibraryDragImage,
  setLibraryDragPreview,
} from '../core/drag-preview'
import ModelThumbnail from './ModelThumbnail.vue'
import AppIcon from './AppIcon.vue'
const props = defineProps<{ disabled: boolean }>()
const emit = defineEmits<{ symbol: [key: string] }>()
const search = ref('')
const categoryOrder = ['原场景模型', '写实环境', '建筑园区', 'BIM楼层', '数字孪生', '工业设备']
const groups = computed(() =>
  categoryOrder
    .map((name) => ({
      name,
      items: modelCatalog.filter(
        (m) =>
          m.category === name &&
          (m.name + m.description + m.category).includes(search.value.trim()),
      ),
    }))
    .filter((g) => g.items.length),
)
function drag(event: DragEvent, kind: string) {
  if (props.disabled) {
    event.preventDefault()
    return
  }
  const model = modelCatalog.find((item) => item.kind === kind)
  event.dataTransfer?.setData('application/x-xutu-symbol', 'model-' + kind)
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'copy'
    setLibraryDragPreview({
      kind: 'model',
      label: model?.name ?? '3D 模型',
      modelKind: model?.kind,
      modelColor: model?.color,
      width: 220,
      height: 160,
    })
    setLibraryDragImage(event)
  }
}
</script>
<template>
  <div class="resource-library model-library">
    <div class="library-search">
      <NInput
        v-model:value="search"
        placeholder="搜索 3D 模型…"
        :input-props="{ 'aria-label': '搜索3D模型' }"
        clearable
        ><template #prefix><AppIcon name="search" :size="16" /></template
      ></NInput>
    </div>
    <div class="library-scroll">
      <section v-for="group in groups" :key="group.name" class="symbol-group">
        <div class="section-label">
          {{ group.name }}<span>{{ group.items.length }}</span>
        </div>
        <div class="symbol-grid">
          <button
            v-for="model in group.items"
            :key="model.kind"
            class="symbol-card model-card"
            :disabled="disabled"
            :draggable="!disabled"
            :aria-label="'添加3D模型 ' + model.name"
            :title="model.description"
            @dragstart="drag($event, model.kind)"
            @dragend="clearLibraryDragPreview"
            @click="emit('symbol', 'model-' + model.kind)"
          >
            <ModelThumbnail :kind="model.kind" :color="model.color" /><span>{{ model.name }}</span>
          </button>
        </div>
      </section>
      <p v-if="!groups.length" class="muted-description empty-search">没有匹配的 3D 模型</p>
    </div>
    <div class="library-note"><AppIcon name="pointer" :size="13" />拖入画布，或点击添加</div>
  </div>
</template>
