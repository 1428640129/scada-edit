<script setup lang="ts">
import { computed } from 'vue'
import type { ModelKind } from '../core/model-catalog'

const props = defineProps<{ kind: ModelKind; color?: string }>()
const previewUrl = computed(() => `${import.meta.env.BASE_URL}model-thumbnails/transparent/${props.kind}.png`)
</script>
<template>
  <img class="model-thumbnail" :src="previewUrl" alt="" aria-hidden="true" draggable="false" />
</template>
