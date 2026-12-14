<script setup lang="ts">
import { computed, ref } from 'vue'
import { NButton, NInput } from 'naive-ui'
import type { ImageAsset } from '../core/assets'
import {
  clearLibraryDragPreview,
  setLibraryDragImage,
  setLibraryDragPreview,
} from '../core/drag-preview'
import AppIcon from './AppIcon.vue'

const props = defineProps<{ assets: ImageAsset[]; disabled: boolean; busy: boolean }>()
const emit = defineEmits<{
  image: [asset: ImageAsset]
  upload: [file: File]
  remove: [id: string]
}>()
const search = ref('')
const imageInput = ref<HTMLInputElement>()
const images = computed(() =>
  props.assets.filter((asset) =>
    asset.name.toLowerCase().includes(search.value.trim().toLowerCase()),
  ),
)
function drag(event: DragEvent, asset: ImageAsset) {
  if (props.disabled) {
    event.preventDefault()
    return
  }
  event.dataTransfer?.setData('application/x-xutu-asset', asset.id)
  if (event.dataTransfer) {
    event.dataTransfer.effectAllowed = 'copy'
    setLibraryDragPreview({
      kind: 'asset',
      label: asset.name,
      src: asset.dataUrl,
      width: asset.width,
      height: asset.height,
    })
    setLibraryDragImage(event)
  }
}
function upload(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file && !props.disabled && !props.busy) emit('upload', file)
}
</script>
<template>
  <div class="resource-library image-asset-library">
    <div class="library-search">
      <NInput
        v-model:value="search"
        placeholder="搜索素材…"
        :input-props="{ 'aria-label': '搜索我的素材' }"
        clearable
      >
        <template #prefix><AppIcon name="search" :size="16" /></template>
      </NInput>
    </div>
    <div class="panel-padding asset-upload">
      <NButton block dashed :disabled="disabled" :loading="busy" @click="imageInput?.click()"
        ><template #icon><AppIcon name="upload" :size="16" /></template>上传图片素材</NButton
      >
    </div>
    <div class="asset-grid library-scroll">
      <div v-for="asset in images" :key="asset.id" class="asset-card">
        <button
          :disabled="disabled"
          :draggable="!disabled"
          :aria-label="'添加图片 ' + asset.name"
          @dragstart="drag($event, asset)"
          @dragend="clearLibraryDragPreview"
          @click="emit('image', asset)"
        >
          <img :src="asset.dataUrl" :alt="asset.name" /><span>{{ asset.name }}</span></button
        ><button
          class="asset-delete"
          :disabled="disabled"
          :aria-label="'删除素材 ' + asset.name"
          @click="emit('remove', asset.id)"
        >
          <AppIcon name="x" :size="12" />
        </button>
      </div>
      <div v-if="!images.length" class="asset-empty">
        <AppIcon name="image" :size="32" /><strong>{{
          assets.length ? '未找到图片' : '收藏自己的图片素材'
        }}</strong>
        <p>上传图标、设备图片或背景图，点击或拖入画布。</p>
        <small>PNG / JPG / WebP / GIF · 单张 ≤ 2 MB</small>
      </div>
    </div>
    <input
      ref="imageInput"
      type="file"
      accept="image/png,image/jpeg,image/webp,image/gif"
      data-testid="asset-input"
      hidden
      @change="upload"
    />
    <div class="library-note">
      <AppIcon name="pointer" :size="15" /><span>拖入画布，或点击添加</span>
    </div>
  </div>
</template>
