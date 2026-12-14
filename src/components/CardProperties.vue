<script setup lang="ts">
import { reactive, watch } from 'vue'
import { NButton, NColorPicker, NInputNumber, NSelect, NSwitch } from 'naive-ui'
import { parseCardSettings, type CardSettings } from '../core/card'
const props = defineProps<{ settings?: CardSettings }>()
const emit = defineEmits<{ update: [settings: CardSettings] }>()
const form = reactive(parseCardSettings(props.settings))
watch(() => props.settings, settings => Object.assign(form, parseCardSettings(settings)), { deep: true })
function update(patch: Partial<CardSettings>) {
  const settings = parseCardSettings({ ...form, ...patch })
  Object.assign(form, settings)
  emit('update', settings)
}
</script>

<template>
  <div class="card-appearance" data-testid="card-appearance">
    <div class="section-label">卡片外观</div>
    <div class="field-grid">
      <div><label class="field-label">圆角（px）</label><NInputNumber v-model:value="form.borderRadius" :min="0" :max="256" :show-button="false" :input-props="{ 'aria-label': '卡片圆角' }" @blur="update({ borderRadius: form.borderRadius ?? 16 })" /></div>
      <div><label class="field-label">边框宽度（px）</label><NInputNumber v-model:value="form.borderWidth" :min="0" :max="20" :show-button="false" :input-props="{ 'aria-label': '卡片边框宽度' }" @blur="update({ borderWidth: form.borderWidth ?? 1 })" /></div>
    </div>
    <label class="field-label">边框样式</label>
    <NSelect :value="form.borderStyle" aria-label="卡片边框样式" :options="[{ label: '实线', value: 'solid' }, { label: '虚线', value: 'dashed' }, { label: '点线', value: 'dotted' }]" @update:value="update({ borderStyle: $event })" />
    <div class="color-field"><span>边框颜色</span><NButton v-if="form.borderColor" text size="tiny" @click="update({ borderColor: '' })">跟随主题</NButton><NColorPicker :value="form.borderColor || '#dce5ef'" aria-label="卡片边框颜色" :modes="['hex']" @complete="update({ borderColor: $event })" /></div>
    <div class="color-field"><span>背景颜色</span><NButton v-if="form.backgroundColor" text size="tiny" @click="update({ backgroundColor: '' })">跟随主题</NButton><NColorPicker :value="form.backgroundColor || '#ffffff'" aria-label="卡片背景颜色" :modes="['hex']" @complete="update({ backgroundColor: $event })" /></div>
    <label class="field-label">阴影</label>
    <NSelect :value="form.shadow" aria-label="卡片阴影" :options="[{ label: '无阴影', value: 'none' }, { label: '柔和阴影', value: 'soft' }, { label: '明显阴影', value: 'medium' }]" @update:value="update({ shadow: $event })" />
    <div class="color-field"><span>标题分割线</span><NSwitch :value="form.headerDivider" aria-label="卡片标题分割线" @update:value="update({ headerDivider: $event })" /></div>
  </div>
</template>

<style scoped>
.card-appearance { margin-top: 18px; padding-top: 15px; border-top: 1px solid var(--n-border-color, #e8edf5); }
.color-field > span { margin-right: auto; }
</style>
