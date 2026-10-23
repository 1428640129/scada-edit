import { onBeforeUnmount, ref } from 'vue'

const PAGE_DRAG_TYPE = 'application/x-scada-page'
type Axis = 'x' | 'y'
type DropTarget = { id: string; after: boolean; axis: Axis }

// 只接受当前编辑器发起的画布排序，组件或文件拖入不参与。
export function usePageReorder(
  disabled: () => boolean,
  move: (sourceId: string, targetId: string, after: boolean) => void,
) {
  const draggedId = ref('')
  const target = ref<DropTarget>()
  let container: HTMLElement | undefined
  let axis: Axis = 'x'
  let pointer = { x: 0, y: 0 }
  let frame = 0

  function reset() {
    cancelAnimationFrame(frame)
    frame = 0
    container = undefined
    target.value = undefined
    draggedId.value = ''
  }
  function start(event: DragEvent, id: string) {
    reset()
    if (disabled() || !event.dataTransfer) {
      event.preventDefault()
      return
    }
    draggedId.value = id
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData(PAGE_DRAG_TYPE, id)
  }
  function locateTarget() {
    if (!container) return
    const items = Array.from(container.querySelectorAll<HTMLElement>('[data-page-id]'))
    const position = pointer[axis]
    const key = axis === 'x' ? 'left' : 'top'
    const end = axis === 'x' ? 'right' : 'bottom'
    const item = items.find((item) => position < item.getBoundingClientRect()[end]) ?? items.at(-1)
    if (!item) {
      target.value = undefined
      return
    }
    const rect = item.getBoundingClientRect()
    target.value = {
      id: item.dataset.pageId!,
      after: position > (rect[key] + rect[end]) / 2,
      axis,
    }
  }
  function scroll() {
    frame = 0
    if (!container || !draggedId.value || disabled()) return
    const rect = container.getBoundingClientRect()
    const start = axis === 'x' ? rect.left : rect.top
    const end = axis === 'x' ? rect.right : rect.bottom
    const position = pointer[axis]
    const margin = Math.min(40, (end - start) / 4)
    const speed = position < start + margin ? -9 : position > end - margin ? 9 : 0
    if (!speed) return
    const previous = axis === 'x' ? container.scrollLeft : container.scrollTop
    if (axis === 'x') container.scrollLeft += speed
    else container.scrollTop += speed
    locateTarget()
    if ((axis === 'x' ? container.scrollLeft : container.scrollTop) !== previous)
      frame = requestAnimationFrame(scroll)
  }
  function over(event: DragEvent, direction: Axis) {
    if (disabled() || !draggedId.value || !event.dataTransfer?.types.includes(PAGE_DRAG_TYPE))
      return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    container = event.currentTarget as HTMLElement
    axis = direction
    pointer = { x: event.clientX, y: event.clientY }
    locateTarget()
    if (!frame) frame = requestAnimationFrame(scroll)
  }
  function leave(event: DragEvent) {
    const element = event.currentTarget as HTMLElement
    if (event.relatedTarget instanceof Node && element.contains(event.relatedTarget)) return
    cancelAnimationFrame(frame)
    frame = 0
    container = undefined
    target.value = undefined
  }
  function drop(event: DragEvent, direction: Axis) {
    if (
      disabled() ||
      !draggedId.value ||
      event.dataTransfer?.getData(PAGE_DRAG_TYPE) !== draggedId.value
    ) {
      reset()
      return
    }
    over(event, direction)
    const destination = target.value
    const sourceId = draggedId.value
    reset()
    if (destination && destination.id !== sourceId)
      move(sourceId, destination.id, destination.after)
  }
  function classes(id: string, direction: Axis) {
    const destination = target.value
    return {
      'is-dragging': draggedId.value === id,
      'drop-before':
        !!destination &&
        destination.axis === direction &&
        destination.id === id &&
        draggedId.value !== id &&
        !destination.after,
      'drop-after':
        !!destination &&
        destination.axis === direction &&
        destination.id === id &&
        draggedId.value !== id &&
        destination.after,
    }
  }
  onBeforeUnmount(reset)
  return { start, over, leave, drop, reset, classes }
}
