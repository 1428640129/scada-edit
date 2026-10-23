<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import { canMoveLayer, canReorderLayer, type LayerMove } from '../core/layer-tree'
import type { StudioPen } from '../core/types'

const props = defineProps<{ layers: StudioPen[]; selectedId?: string; disabled: boolean }>()
const emit = defineEmits<{ select: [id: string]; move: [move: LayerMove] }>()
// The list mirrors the paint stack: topmost components appear first.
const rows = computed(() => [...props.layers].reverse().filter((pen) => pen.name !== 'combine'))
const dragged = ref('')
const destination = ref<LayerMove>()
const list = ref<HTMLElement>()
let frame = 0
let pointer = { x: 0, y: 0 }

function reset() {
  cancelAnimationFrame(frame)
  frame = 0
  dragged.value = ''
  destination.value = undefined
}
watch(() => props.disabled, reset)
onBeforeUnmount(reset)
function start(event: DragEvent, id: string) {
  if (props.disabled || !event.dataTransfer || props.layers.find((pen) => pen.id === id)?.locked) {
    event.preventDefault()
    return
  }
  reset()
  dragged.value = id
  event.dataTransfer.effectAllowed = 'move'
  event.dataTransfer.setData('application/x-scada-layer', id)
}
function locate(element: Element | null) {
  const row = element?.closest<HTMLElement>('[data-layer-id]')
  if (!row || !list.value?.contains(row)) {
    destination.value = undefined
    return
  }
  const bounds = row.getBoundingClientRect()
  const target = props.layers.find((pen) => pen.id === row.dataset.layerId)
  const inside =
    target?.widget?.kind === 'card' &&
    pointer.y >= bounds.top + bounds.height * 0.25 &&
    pointer.y <= bounds.bottom - bounds.height * 0.25
  const move: LayerMove = {
    sourceId: dragged.value,
    targetId: row.dataset.layerId,
    placement: inside ? 'inside' : pointer.y < bounds.top + bounds.height / 2 ? 'before' : 'after',
  }
  destination.value = (inside ? canMoveLayer : canReorderLayer)(props.layers, move)
    ? move
    : undefined
}
function scroll() {
  frame = 0
  if (!list.value || !dragged.value) return
  const box = list.value.getBoundingClientRect()
  const delta = pointer.y < box.top + 30 ? -8 : pointer.y > box.bottom - 30 ? 8 : 0
  if (!delta) return
  const old = list.value.scrollTop
  list.value.scrollTop += delta
  locate(document.elementFromPoint(pointer.x, pointer.y))
  if (old !== list.value.scrollTop) frame = requestAnimationFrame(scroll)
}
function over(event: DragEvent) {
  if (
    props.disabled ||
    !dragged.value ||
    !event.dataTransfer?.types.includes('application/x-scada-layer')
  )
    return
  event.preventDefault()
  pointer = { x: event.clientX, y: event.clientY }
  locate(event.target as Element)
  if (!frame) frame = requestAnimationFrame(scroll)
  event.dataTransfer.dropEffect = destination.value ? 'move' : 'none'
}
function drop(event: DragEvent) {
  if (
    !dragged.value ||
    props.disabled ||
    event.dataTransfer?.getData('application/x-scada-layer') !== dragged.value
  ) {
    reset()
    return
  }
  over(event)
  const move = destination.value
  reset()
  if (move) emit('move', move)
}
function leave(event: DragEvent) {
  if (
    event.relatedTarget instanceof Node &&
    (event.currentTarget as HTMLElement).contains(event.relatedTarget)
  )
    return
  cancelAnimationFrame(frame)
  frame = 0
  destination.value = undefined
}
function label(pen: StudioPen) {
  return pen.label || pen.text || pen.name || '组件'
}
</script>

<template>
  <div class="layer-library">
    <div
      ref="list"
      class="layers-list layer-stack-list"
      role="list"
      aria-label="组件叠放顺序"
      @dragover="over"
      @drop="drop"
      @dragleave="leave"
      @dragend="reset"
    >
      <div
        v-for="row in rows"
        :key="row.id"
        class="layer-row"
        role="listitem"
        :data-layer-id="row.id"
        :aria-current="selectedId === row.id ? 'true' : undefined"
        :class="{
          active: selectedId === row.id,
          'is-locked': !!row.locked,
          'is-dragging': dragged === row.id,
          'drop-before': destination?.targetId === row.id && destination?.placement === 'before',
          'drop-after': destination?.targetId === row.id && destination?.placement === 'after',
          'drop-inside': destination?.targetId === row.id && destination?.placement === 'inside',
        }"
        :draggable="!disabled && !row.locked"
        @dragstart="start($event, row.id!)"
      >
        <span class="layer-grip" aria-hidden="true">⠿</span>
        <button
          class="layer-select"
          :disabled="disabled"
          :title="label(row)"
          :aria-pressed="selectedId === row.id"
          @click="$emit('select', row.id!)"
        >
          <AppIcon
            :name="row.name === 'text' ? 'type' : row.name === 'line' ? 'line' : 'square'"
            :size="15"
          />
          <span>{{ label(row) }}</span>
        </button>
      </div>
      <div v-if="!rows.length" class="empty-search muted-description">画布中还没有图形</div>
    </div>
  </div>
</template>

<style scoped>
.layer-library {
  display: flex;
  flex-direction: column;
  min-height: 0;
  flex: 1;
}
.layer-stack-list {
  min-height: 0;
  padding: 0 7px 12px;
}
.layer-row {
  display: flex;
  align-items: center;
  min-height: 40px;
  position: relative;
  box-sizing: border-box;
  border: 1px solid transparent;
  border-radius: 5px;
  color: #7f8ca1;
  padding-left: 7px;
  transition:
    background-color 120ms ease,
    border-color 120ms ease,
    color 120ms ease,
    box-shadow 120ms ease;
}
.layer-row:hover {
  background: #8daee714;
}
.layer-row.active {
  border-color: #b7caff;
  background: #e7efff;
  color: #245bcc;
  box-shadow: 0 1px 3px #3564e426;
}
.layer-row.active::before {
  content: '';
  position: absolute;
  top: 7px;
  bottom: 7px;
  left: 3px;
  width: 3px;
  border-radius: 2px;
  background: #3564e4;
}
.layer-grip {
  width: 14px;
  color: #9da9bb;
  font-size: 17px;
  opacity: 0.65;
}
.layer-row.active .layer-grip {
  color: #3564e4;
  opacity: 1;
}
.layer-select {
  display: flex;
  flex: 1;
  min-width: 0;
  align-items: center;
  gap: 8px;
  border: 0;
  background: transparent;
  color: inherit;
  font-size: 11px;
  padding: 11px 7px;
  text-align: left;
  cursor: pointer;
}
.layer-select > span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.layer-row.active .layer-select {
  font-weight: 600;
}
.layer-select svg {
  flex-shrink: 0;
}
.layer-row[draggable='true'] {
  cursor: grab;
}
.layer-row.is-dragging {
  opacity: 0.4;
}
.layer-row.is-locked {
  opacity: 0.55;
  filter: grayscale(1);
}
.layer-row.drop-before::before,
.layer-row.drop-after::after {
  content: '';
  position: absolute;
  left: 6px;
  right: 6px;
  height: 2px;
  background: #638dff;
  pointer-events: none;
}
.layer-row.drop-before::before {
  top: 0;
}
.layer-row.drop-after::after {
  bottom: 0;
}
.layer-row.drop-inside {
  background: #638dff20;
  box-shadow: inset 0 0 0 1px #638dff;
}
.layer-select:focus-visible {
  outline: 2px solid #7295ec;
  outline-offset: -2px;
  border-radius: 4px;
}
:global(html[data-appearance='dark'] .layer-library .layer-row) {
  color: #bac5d5;
}
:global(html[data-appearance='dark'] .layer-library .layer-row.active) {
  border-color: #426bb4;
  background: #1b3158;
  color: #a8c2ff;
  box-shadow: 0 1px 4px #0000004d;
}
:global(html[data-appearance='dark'] .layer-library .layer-row.active::before) {
  background: #79a2ff;
}
:global(html[data-appearance='dark'] .layer-library .layer-row.active .layer-grip) {
  color: #79a2ff;
}
</style>
