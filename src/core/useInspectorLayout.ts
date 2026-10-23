import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'

type InspectorMode = 'docked' | 'modal'
const STORAGE_KEY = 'xutu-studio.inspector-layout.v2'
const LEGACY_STORAGE_KEY = 'xutu-studio.inspector-layout.v1'

export function useInspectorLayout() {
  const mode = ref<InspectorMode>('modal')
  const opened = ref(false)
  const panel = ref<HTMLElement>()
  const dialog = ref<HTMLElement>()
  const offset = reactive({ x: 0, y: 0 })
  const dragging = ref(false)
  const dialogStyle = computed(() => ({ left: offset.x + 'px', top: offset.y + 'px' }))
  let drag: { handle: HTMLElement; pointerId: number; x: number; y: number } | undefined

  function moveTo(x: number, y: number) {
    if (!dialog.value) return
    const rect = dialog.value.getBoundingClientRect()
    const left = rect.left - offset.x
    const top = rect.top - offset.y
    const margin = 8
    offset.x = Math.max(margin - left, Math.min(x, window.innerWidth - margin - rect.width - left))
    offset.y = Math.max(margin - top, Math.min(y, window.innerHeight - margin - rect.height - top))
  }
  function stopDrag() {
    const previous = drag
    drag = undefined
    dragging.value = false
    if (previous?.handle.hasPointerCapture(previous.pointerId))
      previous.handle.releasePointerCapture(previous.pointerId)
  }
  function startDrag(event: PointerEvent) {
    if (mode.value !== 'modal' || !opened.value || event.button !== 0 || !event.isPrimary) return
    if ((event.target as Element).closest('.inspector-heading-actions')) return
    const handle = event.currentTarget as HTMLElement
    stopDrag()
    // Commit the active field before moving the dialog, just as a normal title click would.
    if (document.activeElement instanceof HTMLElement && panel.value?.contains(document.activeElement))
      document.activeElement.blur()
    event.preventDefault()
    handle.setPointerCapture(event.pointerId)
    drag = { handle, pointerId: event.pointerId, x: event.clientX - offset.x, y: event.clientY - offset.y }
    dragging.value = true
  }
  function moveDrag(event: PointerEvent) {
    if (!drag || event.pointerId !== drag.pointerId) return
    moveTo(event.clientX - drag.x, event.clientY - drag.y)
  }
  function resizeDialog() {
    stopDrag()
    if (mode.value === 'modal' && opened.value) moveTo(offset.x, offset.y)
  }
  watch([mode, opened], () => {
    stopDrag()
    offset.x = 0
    offset.y = 0
  })
  onMounted(() => window.addEventListener('resize', resizeDialog))
  onBeforeUnmount(() => {
    stopDrag()
    window.removeEventListener('resize', resizeDialog)
  })
  try {
    const current = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    const legacy = JSON.parse(localStorage.getItem(LEGACY_STORAGE_KEY) ?? 'null')
    if (current?.mode === 'docked' || current?.mode === 'modal') mode.value = current.mode
    // 旧浮窗继续迁移为弹窗；旧侧栏设置使用新的默认弹窗交互。
    else if (legacy?.mode === 'modal' || legacy?.mode === 'floating') mode.value = 'modal'
  } catch {
    // 读取偏好失败时使用默认弹窗。
  }
  watch(
    mode,
    (value) => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ mode: value }))
      } catch {
        // 存储不可用时仍可在当前会话切换显示方式。
      }
    },
    { immediate: true },
  )
  function show() {
    opened.value = true
    if (mode.value === 'docked') void nextTick(() => panel.value?.focus({ preventScroll: true }))
  }
  function close() {
    if (mode.value !== 'modal') return
    if (
      document.activeElement instanceof HTMLElement &&
      panel.value?.contains(document.activeElement)
    )
      document.activeElement.blur()
    opened.value = false
  }
  function setMode(value: string) {
    if (value !== 'docked' && value !== 'modal') return
    mode.value = value
    show()
  }
  return { mode, opened, panel, dialog, dialogStyle, dragging, startDrag, moveDrag, stopDrag, show, close, setMode }
}
