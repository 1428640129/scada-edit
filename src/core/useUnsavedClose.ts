import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useDialog, type DialogReactive } from 'naive-ui'

interface CloseOptions {
  blocked?: () => boolean
  content?: string
  positiveText?: string
}

export function useUnsavedClose(dirty: () => boolean, close: () => void, options: CloseOptions = {}) {
  const dialog = useDialog()
  let prompt: DialogReactive | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  function dismiss() {
    clearTimeout(timer)
    timer = undefined
    prompt?.destroy()
    prompt = undefined
  }
  function requestClose() {
    if (options.blocked?.() || prompt || timer !== undefined) return
    if (!dirty()) { close(); return }
    // Create the confirmation after the triggering Escape event has finished,
    // so that same event cannot immediately dismiss the new dialog.
    timer = setTimeout(() => {
      timer = undefined
      if (options.blocked?.()) return
      const currentPrompt: DialogReactive = dialog.warning({
        title: '未保存的修改',
        content: options.content ?? '修改尚未保存，关闭后可能丢失。是否确认关闭？',
        positiveText: options.positiveText ?? '放弃修改并关闭',
        negativeText: '继续编辑',
        onPositiveClick() {
          if (options.blocked?.()) return false
          close()
        },
        onAfterLeave() { if (prompt === currentPrompt) prompt = undefined },
      })
      prompt = currentPrompt
    }, 0)
  }
  onBeforeUnmount(dismiss)
  return { requestClose, dismiss }
}

export function useDraftClose(open: () => boolean, draft: () => unknown, close: () => void, options: CloseOptions = {}) {
  const initial = ref('')
  function markSaved() { initial.value = JSON.stringify(draft()) ?? '' }
  const dirty = computed(() => open() && (JSON.stringify(draft()) ?? '') !== initial.value)
  const guard = useUnsavedClose(() => dirty.value, close, options)
  watch(open, value => { if (value) markSaved(); else guard.dismiss() }, { immediate: true })
  return { ...guard, dirty, markSaved }
}
