<script setup lang="ts">
import { ref } from 'vue'
import type { ImageAsset } from '../core/assets'
import DeviceLibrary from './DeviceLibrary.vue'
import ImageAssetLibrary from './ImageAssetLibrary.vue'

defineProps<{ assets: ImageAsset[]; disabled: boolean; busy: boolean }>()
const emit = defineEmits<{
  symbol: [key: string]
  image: [asset: ImageAsset]
  upload: [file: File]
  remove: [id: string]
}>()
const section = ref<'devices' | 'images'>('devices')
</script>

<template>
  <div class="resource-library device-resource-library">
    <div class="resource-tabs" role="group" aria-label="设备资源分类">
      <button
        type="button"
        :class="{ active: section === 'devices' }"
        :aria-pressed="section === 'devices'"
        @click="section = 'devices'"
      >
        设备图元
      </button>
      <button
        type="button"
        :class="{ active: section === 'images' }"
        :aria-pressed="section === 'images'"
        @click="section = 'images'"
      >
        图片素材
      </button>
    </div>
    <DeviceLibrary
      v-show="section === 'devices'"
      :disabled="disabled"
      @symbol="emit('symbol', $event)"
    />
    <ImageAssetLibrary
      v-show="section === 'images'"
      :assets="assets"
      :disabled="disabled"
      :busy="busy"
      @image="emit('image', $event)"
      @upload="emit('upload', $event)"
      @remove="emit('remove', $event)"
    />
  </div>
</template>
