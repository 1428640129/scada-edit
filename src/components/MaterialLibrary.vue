<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { NButton, NInput } from 'naive-ui'
import { Folder } from '@lucide/vue'
import AppIcon from './AppIcon.vue'
import ImageAssetLibrary from './ImageAssetLibrary.vue'
import { useMaterialsStore } from '../stores/materials'
import {
  clearLibraryDragPreview,
  setLibraryDragImage,
  setLibraryDragPreview,
} from '../core/drag-preview'
import type { ImageAsset } from '../core/assets'
import type { Material } from '../core/materials'

const props = defineProps<{ assets: ImageAsset[]; disabled: boolean; busy: boolean }>()
const emit = defineEmits<{
  material: [id: string]
  image: [asset: ImageAsset]
  upload: [file: File]
  remove: [id: string]
}>()
const materials = useMaterialsStore()
const section = ref<'system' | 'local'>('system')
const search = ref('')
const expanded = ref<string[]>([])
const failedThumbnails = ref<Set<string>>(new Set())
const query = computed(() => search.value.trim().toLocaleLowerCase())
const categories = computed(() =>
  materials.categories
    .map((category) => {
      const state = materials.folders[category.id]
      const categoryMatches = category.name.toLocaleLowerCase().includes(query.value)
      return {
        ...category,
        state,
        rows: (state?.rows ?? []).filter(
          (item) =>
            !query.value || categoryMatches || item.name.toLocaleLowerCase().includes(query.value),
        ),
      }
    })
    .filter(
      (category) =>
        !query.value ||
        category.rows.length ||
        category.name.toLocaleLowerCase().includes(query.value),
    ),
)
const allExpanded = computed(
  () =>
    categories.value.length > 0 &&
    categories.value.every((category) => expanded.value.includes(category.id)),
)
onMounted(() => void materials.loadCategories())
function toggle(id: string) {
  if (query.value) return
  expanded.value = expanded.value.includes(id)
    ? expanded.value.filter((key) => key !== id)
    : [...expanded.value, id]
}
function toggleAll() {
  if (query.value) return
  expanded.value = allExpanded.value ? [] : categories.value.map((category) => category.id)
}
function activate(categoryId: string, item: Material) {
  if (item.folder) {
    void materials.loadFolder(categoryId, [
      ...(materials.folders[categoryId]?.path ?? []),
      { id: item.id, name: item.name },
    ])
  } else if (!props.disabled && !props.busy) emit('material', item.id)
}
function drag(event: DragEvent, item: Material) {
  if (props.disabled || props.busy || item.folder) return event.preventDefault()
  event.dataTransfer?.setData('application/x-scada-material', item.id)
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'copy'
    setLibraryDragPreview({
      kind: 'material',
      label: item.name,
      src: item.thumbnail || item.url,
      width: 160,
      height: 160,
    })
    setLibraryDragImage(event)
  }
}
</script>

<template>
  <div class="resource-library material-library">
    <div class="resource-tabs" role="group" aria-label="素材来源">
      <button
        type="button"
        :class="{ active: section === 'system' }"
        :aria-pressed="section === 'system'"
        @click="section = 'system'"
      >
        系统素材
      </button>
      <button
        type="button"
        :class="{ active: section === 'local' }"
        :aria-pressed="section === 'local'"
        @click="section = 'local'"
      >
        我的素材
      </button>
    </div>
    <div v-show="section === 'system'" class="resource-library">
      <div class="library-search material-search">
        <NInput
          v-model:value="search"
          placeholder="搜索素材或分类…"
          :input-props="{ 'aria-label': '搜索素材' }"
          clearable
        >
          <template #prefix><AppIcon name="search" :size="16" /></template>
        </NInput>
        <button
          type="button"
          class="device-expand-all"
          :disabled="!!query || !categories.length"
          :aria-label="allExpanded ? '收起全部素材分类' : '展开全部素材分类'"
          :title="query ? '搜索时自动展开匹配分类' : allExpanded ? '收起全部分类' : '展开全部分类'"
          @click="toggleAll"
        >
          <AppIcon name="list" :size="18" />
        </button>
      </div>
      <div class="library-scroll" :aria-busy="materials.loading">
        <div v-if="materials.error" class="material-message" role="alert">
          <p>{{ materials.error }}</p>
          <NButton size="small" @click="materials.loadCategories(true)">重试</NButton>
        </div>
        <p
          v-else-if="materials.loading && !materials.categories.length"
          class="material-message"
          role="status"
        >
          正在加载素材…
        </p>
        <p v-else-if="!categories.length" class="material-message">
          {{ query ? '没有匹配的素材' : '暂无素材，请在素材管理中添加' }}
        </p>
        <section v-for="category in categories" :key="category.id" class="material-group">
          <button
            class="device-group-heading material-group-heading"
            :aria-label="category.name + '分类'"
            :aria-expanded="!!query || expanded.includes(category.id)"
            @click="toggle(category.id)"
          >
            <AppIcon
              :name="query || expanded.includes(category.id) ? 'select' : 'chevron'"
              :size="15"
            />
            <span>{{ category.name }}</span>
          </button>
          <template v-if="query || expanded.includes(category.id)">
            <div v-if="category.state?.path.length" class="material-breadcrumb">
              <button
                :aria-label="category.name + '返回上级'"
                @click="materials.loadFolder(category.id, category.state.path.slice(0, -1))"
              >
                <AppIcon name="back" :size="14" />返回上级
              </button>
              <span :title="category.state.path.map((item) => item.name).join(' / ')">{{
                category.state.path.at(-1)?.name
              }}</span>
            </div>
            <p
              v-if="!category.state || category.state.loading"
              class="material-message"
              role="status"
            >
              正在加载…
            </p>
            <div v-else-if="category.state.error" class="material-message" role="alert">
              <p>{{ category.state.error }}</p>
              <NButton size="small" @click="materials.loadFolder(category.id, category.state.path)"
                >重新加载</NButton
              >
            </div>
            <p v-else-if="!category.rows.length" class="material-message">
              {{ query ? '没有匹配的素材' : '此文件夹为空' }}
            </p>
            <div v-else class="symbol-grid material-grid">
              <button
                v-for="item in category.rows"
                :key="item.id"
                class="symbol-card material-card"
                :disabled="!item.folder && (disabled || busy)"
                :draggable="!item.folder && !disabled && !busy"
                :aria-label="(item.folder ? '打开文件夹 ' : '添加素材 ') + item.name"
                :title="item.name"
                @click="activate(category.id, item)"
                @dragstart="drag($event, item)"
                @dragend="clearLibraryDragPreview"
              >
                <Folder v-if="item.folder" :size="36" :stroke-width="1.5" aria-hidden="true" />
                <img
                  v-else-if="item.thumbnail && !failedThumbnails.has(item.thumbnail)"
                  :src="item.thumbnail"
                  alt=""
                  loading="lazy"
                  @error="failedThumbnails.add(item.thumbnail)"
                />
                <AppIcon v-else name="image" :size="36" />
                <span>{{ item.name }}</span>
              </button>
            </div>
          </template>
        </section>
      </div>
      <div class="library-note">
        <AppIcon name="pointer" :size="13" />{{ busy ? '正在加载图片…' : '拖入画布，或点击添加' }}
      </div>
    </div>
    <ImageAssetLibrary
      v-show="section === 'local'"
      :assets="assets"
      :disabled="disabled"
      :busy="busy"
      @image="emit('image', $event)"
      @upload="emit('upload', $event)"
      @remove="emit('remove', $event)"
    />
  </div>
</template>

<style scoped>
.material-search {
  display: flex;
  align-items: center;
  gap: 7px;
}
.material-group {
  margin-bottom: 3px;
}
.material-group-heading {
  min-height: 48px;
}
.material-search .n-input {
  min-width: 0;
}
.material-message {
  padding: 8px 14px;
  color: var(--text-muted, #8996a8);
  font-size: 12px;
  overflow-wrap: anywhere;
}
.material-message p {
  margin: 0 0 8px;
}
.material-grid {
  padding-bottom: 10px;
}
.material-card img {
  width: 48px;
  height: 48px;
  object-fit: contain;
}
.material-card span {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.material-breadcrumb {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 12px 8px;
  font-size: 12px;
  color: var(--text-muted, #8996a8);
}
.material-breadcrumb button {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 3px;
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
}
.material-breadcrumb button:hover {
  color: var(--primary, #3564e4);
}
.material-breadcrumb > span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
