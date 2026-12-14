<script setup lang="ts">
import { computed, useId } from 'vue'
import { symbolThumbnails, type ThumbnailShape } from '../core/symbol-thumbnails'
import AppIcon from './AppIcon.vue'
import processAssets from '../assets/chiller-animation.json' with { type: 'json' }

const props = defineProps<{ symbolKey: string; fallback: string }>()
const shapes = computed(() => symbolThumbnails[props.symbolKey])
const gradientId = useId() + '-thumbnail-gradient'
const hasGradient = computed(() => shapes.value?.some((shape) => shape.attrs.fill === 'gradient'))
function attributes(shape: ThumbnailShape) {
  return shape.attrs.fill === 'gradient'
    ? { ...shape.attrs, fill: 'url(#' + gradientId + ')' }
    : shape.attrs
}
</script>

<template>
  <img v-if="symbolKey === 'process-fan'" :src="processAssets.rotor" class="symbol-thumbnail" width="48" height="32" style="object-fit:contain" alt="" />
  <svg
    v-else-if="shapes"
    class="symbol-thumbnail"
    :data-thumbnail="symbolKey"
    viewBox="0 0 64 44"
    width="48"
    height="32"
    fill="none"
    stroke="currentColor"
    stroke-width="1.8"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <defs v-if="hasGradient">
      <linearGradient :id="gradientId" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="currentColor" />
        <stop offset="1" stop-color="currentColor" stop-opacity="0.1" />
      </linearGradient>
    </defs>
    <component
      :is="shape.tag"
      v-for="(shape, index) in shapes"
      :key="index"
      v-bind="attributes(shape)"
    />
  </svg>
  <AppIcon v-else :name="fallback" :size="29" />
</template>

<style scoped>
.symbol-thumbnail {
  display: block;
  overflow: visible;
  pointer-events: none;
}
</style>
