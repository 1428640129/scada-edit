<script setup lang="ts">
import { ref } from 'vue'
import { NRadioGroup, NRadioButton } from 'naive-ui'
import { layoutTemplates, type LayoutTemplate } from '../core/templates'
defineProps<{ disabled: boolean }>()
const emit = defineEmits<{ create: [template: LayoutTemplate, theme: 'light' | 'dark'] }>()
const theme = ref<'light' | 'dark'>('dark')
</script>
<template>
  <div class="template-library">
    <NRadioGroup v-model:value="theme" size="small" class="template-theme" :disabled="disabled"
      ><NRadioButton value="dark">深色模板</NRadioButton
      ><NRadioButton value="light">浅色模板</NRadioButton></NRadioGroup
    >
    <div class="template-grid">
      <button
        v-for="template in layoutTemplates"
        :key="template.id"
        class="template-card"
        :disabled="disabled"
        :aria-label="'使用模板 ' + template.name"
        :title="template.description"
        @click="emit('create', template, theme)"
      >
        <div class="template-thumb" :class="theme">
          <span class="template-title-line"></span>
          <div class="template-cells">
            <span
              v-for="(cell, index) in template.cells"
              :key="index"
              :style="{
                left: cell.x * 100 + '%',
                top: cell.y * 100 + '%',
                width: cell.w * 100 + '%',
                height: cell.h * 100 + '%',
              }"
            ></span>
          </div>
        </div>
        <span>{{ template.name }}</span>
      </button>
    </div>
    <div class="panel-description template-footnote">
      布局区域和标题都是独立图形，可继续放置设备、文本和图片。
    </div>
  </div>
</template>
