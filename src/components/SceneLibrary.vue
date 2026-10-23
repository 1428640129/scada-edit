<script setup lang="ts">
import { computed, ref } from 'vue'
import { NInput, NRadioGroup, NRadioButton } from 'naive-ui'
import {
  sceneLayoutOptions,
  sceneTemplates,
  type SceneLayoutKind,
  type SceneTemplate,
} from '../core/scenes'
import ModelThumbnail from './ModelThumbnail.vue'
import AppIcon from './AppIcon.vue'
defineProps<{ disabled: boolean }>()
const emit = defineEmits<{
  create: [scene: SceneTemplate, theme: 'light' | 'dark', layout: SceneLayoutKind]
}>()
const theme = ref<'light' | 'dark'>('dark')
const layout = ref<SceneLayoutKind>('focus')
const category = ref('全部')
const search = ref('')
const currentLayout = computed(() => sceneLayoutOptions.find((option) => option.id === layout.value)!)
const scenes = computed(() =>
  sceneTemplates.filter(
    (s) =>
      (category.value === '全部' || s.name === category.value) &&
      (s.name + s.description).includes(search.value.trim()),
  ),
)
</script>
<template>
  <div class="resource-library scene-library">
    <div class="library-search">
      <NInput
        v-model:value="search"
        placeholder="搜索场景…"
        :input-props="{ 'aria-label': '搜索场景' }"
        clearable
        ><template #prefix><AppIcon name="search" :size="16" /></template
      ></NInput>
    </div>
    <div class="scene-filters">
      <button
        v-for="name in ['全部', ...sceneTemplates.map((s) => s.name)]"
        :key="name"
        :class="{ active: category === name }"
        @click="category = name"
      >
        {{ name }}
      </button>
    </div>
    <NRadioGroup v-model:value="theme" size="small" class="template-theme" :disabled="disabled">
      <NRadioButton value="dark">深色场景</NRadioButton
      ><NRadioButton value="light">浅色场景</NRadioButton>
    </NRadioGroup>
    <div class="scene-layout-picker">
      <div class="scene-layout-heading">
        <strong>布局方式</strong><small>{{ currentLayout.description }}</small>
      </div>
      <div class="scene-layout-switch" role="group" aria-label="场景布局">
        <button
          v-for="option in sceneLayoutOptions"
          :key="option.id"
          type="button"
          :class="{ active: layout === option.id }"
          :aria-pressed="layout === option.id"
          :disabled="disabled"
          :title="option.name"
          @click="layout = option.id"
        >
          {{ option.name }}
        </button>
      </div>
    </div>
    <div class="library-scroll scene-card-list">
      <button
        v-for="scene in scenes"
        :key="scene.id"
        class="scene-card"
        :class="[theme, `scene-card-layout-${layout}`]"
        :disabled="disabled"
        :aria-label="'使用场景 ' + scene.name"
        :title="`使用${scene.name}创建${currentLayout.name}画布`"
        @click="emit('create', scene, theme, layout)"
      >
        <div class="scene-thumbnail">
          <span class="scene-thumb-heading"></span
          ><ModelThumbnail :kind="scene.id" :color="scene.color" />
          <div class="scene-thumb-layout" aria-hidden="true">
            <i v-for="cell in 7" :key="cell"></i>
          </div>
          <span class="scene-thumb-tag">{{ currentLayout.name }}</span>
        </div>
        <div class="scene-card-copy">
          <strong>{{ scene.name }}</strong
          ><span>{{ scene.description }}</span
          ><small>1920 × 1080 · {{ currentLayout.name }} · 可编辑</small>
        </div>
      </button>
      <p v-if="!scenes.length" class="muted-description empty-search">没有匹配的场景</p>
    </div>
  </div>
</template>
