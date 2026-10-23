<script setup lang="ts">
import AppIcon from './AppIcon.vue'
withDefaults(
  defineProps<{
    modelValue: 'text' | 'image' | 'inherit'
    allowInherit?: boolean
    compact?: boolean
  }>(),
  { allowInherit: false, compact: false },
)
defineEmits<{ 'update:modelValue': [value: 'text' | 'image' | 'inherit'] }>()
</script>
<template>
  <div
    class="table-display-type"
    :class="{ compact }"
    role="group"
    aria-label="回显方式"
    data-testid="table-display-type"
  >
    <button
      v-if="allowInherit"
      type="button"
      :aria-pressed="modelValue === 'inherit'"
      @click="$emit('update:modelValue', 'inherit')"
    >
      跟随整列
    </button>
    <button
      type="button"
      :aria-pressed="modelValue === 'text'"
      @click="$emit('update:modelValue', 'text')"
    >
      <AppIcon name="type" :size="14" />文字
    </button>
    <button
      type="button"
      :aria-pressed="modelValue === 'image'"
      @click="$emit('update:modelValue', 'image')"
    >
      <AppIcon name="image" :size="14" />图片
    </button>
  </div>
</template>
<style scoped>
.table-display-type {
  display: flex;
  gap: 3px;
  padding: 3px;
  border: 1px solid var(--studio-border, #e5e9f2);
  background: var(--studio-input, #f5f7fb);
  border-radius: 7px;
  min-width: 0;
}
.table-display-type button {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  flex: 1;
  min-width: 0;
  height: 31px;
  padding: 0 12px;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--studio-secondary, #738097);
  white-space: nowrap;
  font-size: 12px;
  transition:
    background 0.15s,
    color 0.15s;
}
.table-display-type button:hover {
  color: var(--studio-accent, #3564e4);
}
.table-display-type button[aria-pressed='true'] {
  color: var(--studio-accent, #3564e4);
  background: var(--studio-panel, #fff);
  box-shadow: 0 1px 4px #172b4d12;
  font-weight: 600;
}
.table-display-type.compact {
  padding: 2px;
  flex-shrink: 0;
}
.compact button {
  height: 25px;
  padding: 0 8px;
  font-size: 11px;
  gap: 4px;
}
</style>
