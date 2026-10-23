<script setup lang="ts">
import { computed } from 'vue'
import type { WidgetConfig } from '../core/widgets'
import { createMenuSettings, menuEntries, type MenuContext } from '../core/menu'
const props = defineProps<{ config: WidgetConfig; preview: boolean; navigation?: MenuContext }>()
const emit = defineEmits<{ navigate: [id: string] }>()
const settings = computed(() => props.config.menu ?? createMenuSettings())
const entries = computed(() => menuEntries(settings.value, props.navigation ?? { currentPageId: '', pages: [] }))
</script>
<template>
  <nav class="page-menu" :class="'menu-' + settings.layout" :aria-label="config.title || '页面菜单'" :style="{ '--menu-accent': config.color }">
    <div v-if="settings.showTitle" class="menu-heading">{{ config.title }}</div>
    <div class="menu-items">
      <button v-for="item in entries" :key="item.id" type="button" class="page-menu-item"
        :class="{ 'is-active': item.active, 'is-unavailable': item.disabled || config.disabled }"
        :disabled="!preview || config.disabled || item.disabled" :aria-current="item.active ? 'page' : undefined"
        :title="item.disabled ? '目标页面不可访问或菜单项已禁用' : item.label"
        @click.stop="emit('navigate', item.target)">
        <span>{{ item.label }}</span>
      </button>
      <div v-if="!entries.length" class="menu-empty">{{ settings.mode === 'custom' ? '请在属性中添加菜单项并选择画布' : '暂无可访问页面' }}</div>
    </div>
  </nav>
</template>
<style scoped>
.page-menu { display: flex; width: 100%; height: 100%; min-height: 0; flex-direction: column; gap: 10px; }
.menu-heading { flex: 0 0 auto; padding: 3px 6px; font-size: 14px; font-weight: 600; }
.menu-items { display: flex; flex: 1; min-height: 0; align-items: center; gap: 6px; overflow: auto; }
.page-menu-item { flex: 0 0 auto; border: 0; border-radius: 6px; padding: 10px 18px; color: inherit; background: transparent; font: inherit; font-size: 14px; text-align: left; cursor: pointer; transition: background .15s, color .15s; }
.page-menu-item:not(:disabled):hover { background: color-mix(in srgb, var(--menu-accent) 10%, transparent); color: var(--menu-accent); }
.page-menu-item.is-active { color: var(--menu-accent); background: color-mix(in srgb, var(--menu-accent) 14%, transparent); font-weight: 600; }
.page-menu-item.is-unavailable { opacity: .45; cursor: not-allowed; }
.menu-vertical .menu-items { flex-direction: column; align-items: stretch; justify-content: flex-start; }
.menu-vertical .page-menu-item { white-space: normal; overflow-wrap: anywhere; }
.menu-horizontal .page-menu-item { white-space: nowrap; }
.menu-empty { padding: 8px; color: var(--widget-muted); font-size: 12px; }
</style>
