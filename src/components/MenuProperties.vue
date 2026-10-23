<script setup lang="ts">
import { computed } from 'vue'
import { NSelect, NInput, NSwitch, NButton } from 'naive-ui'
import type { WidgetConfig } from '../core/widgets'
import { createMenuSettings, type MenuSettings, type MenuItem } from '../core/menu'
import { uid } from '../core/types'
const props = defineProps<{ widget: WidgetConfig; pages?: { id: string; name: string }[] }>()
const emit = defineEmits<{ update: [widget: WidgetConfig] }>()
const settings = computed(() => props.widget.menu ?? createMenuSettings())
const pageOptions = computed(() => (props.pages ?? []).map(p => ({ label: p.name, value: p.id })))
function patch(value: Partial<MenuSettings>) { emit('update', { ...props.widget, menu: { ...settings.value, ...value } }) }
function row(index: number, value: Partial<MenuItem>) {
  patch({ items: settings.value.items.map((item, i) => i === index ? { ...item, ...value } : item) })
}
function add() { patch({ items: [...settings.value.items, { id: uid(), label: '', pageId: '', disabled: false }] }) }
function move(index: number, direction: number) {
  const items = [...settings.value.items], next = index + direction
  if (next < 0 || next >= items.length) return
  ;[items[index], items[next]] = [items[next]!, items[index]!]
  patch({ items })
}
</script>
<template>
  <section class="menu-properties">
    <label class="field-label">菜单方向</label>
    <NSelect :value="settings.layout" aria-label="菜单方向" :options="[{ label: '横向导航', value: 'horizontal' }, { label: '纵向侧栏', value: 'vertical' }]" @update:value="patch({ layout: $event })" />
    <p class="muted-description">切换为纵向时，默认与画布上下边缘对齐；之后仍可在位置与尺寸中调整高度。</p>
    <label class="field-label">菜单内容</label>
    <NSelect :value="settings.mode" aria-label="菜单内容" :options="[{ label: '自动列出项目页面', value: 'auto' }, { label: '自定义菜单项', value: 'custom' }]" @update:value="patch({ mode: $event })" />
    <div class="color-field"><span>显示菜单标题</span><NSwitch :value="settings.showTitle" aria-label="显示菜单标题" @update:value="patch({ showTitle: $event })" /></div>
    <template v-if="settings.mode === 'custom'">
      <article v-for="(item, i) in settings.items" :key="item.id" class="menu-item-config">
        <div class="menu-item-toolbar"><span>菜单项 {{ i + 1 }}</span>
          <NButton text size="tiny" :disabled="i === 0" :aria-label="'菜单项上移 ' + (i + 1)" @click="move(i, -1)">上移</NButton>
          <NButton text size="tiny" :disabled="i === settings.items.length - 1" :aria-label="'菜单项下移 ' + (i + 1)" @click="move(i, 1)">下移</NButton>
          <NButton text size="tiny" type="error" :aria-label="'删除菜单项 ' + (i + 1)" @click="patch({ items: settings.items.filter((_, n) => n !== i) })">删除</NButton>
        </div>
        <NInput :value="item.label" placeholder="菜单名称（留空跟随画布名）" :maxlength="120" :input-props="{ 'aria-label': '菜单名称 ' + (i + 1) }" @update:value="row(i, { label: $event })" />
        <NSelect :value="item.pageId || null" :options="pageOptions" filterable clearable placeholder="选择目标画布" :aria-label="'菜单目标画布 ' + (i + 1)" @update:value="row(i, { pageId: $event || '' })" />
        <div class="color-field"><span>禁用此项</span><NSwitch :value="item.disabled" :aria-label="'禁用菜单项 ' + (i + 1)" @update:value="row(i, { disabled: $event })" /></div>
      </article>
      <NButton block :disabled="settings.items.length >= 100" @click="add">添加菜单项</NButton>
    </template>
  </section>
</template>
<style scoped>
.menu-properties { display: flex; flex-direction: column; gap: 9px; }
.menu-properties .field-label { margin-bottom: 0; }
.menu-item-config { border: 1px solid var(--studio-border, #899bb54d); border-radius: 8px; padding: 10px; display: flex; flex-direction: column; gap: 9px; }
.menu-item-toolbar { display: flex; align-items: center; gap: 9px; font-size: 11px; color: var(--studio-secondary, #899bb5); }
.menu-item-toolbar span { flex: 1; }
</style>
