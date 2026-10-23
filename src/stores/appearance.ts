import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'

type Appearance = 'light' | 'dark'
const STORAGE_KEY = 'xutu-studio.appearance.v1'

export const useAppearanceStore = defineStore('appearance', () => {
  let initial: Appearance = 'dark'
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved === 'light' || saved === 'dark') initial = saved
  } catch {
    // 存储不可用时仍可正常切换当前界面的主题。
  }
  const mode = ref<Appearance>(initial)
  const isDark = computed(() => mode.value === 'dark')
  watch(
    mode,
    (value) => {
      document.documentElement.dataset.appearance = value
      try {
        localStorage.setItem(STORAGE_KEY, value)
      } catch {
        /* 当前会话继续使用所选主题。 */
      }
    },
    { immediate: true, flush: 'sync' },
  )

  function toggle() {
    mode.value = isDark.value ? 'light' : 'dark'
  }
  return { mode, isDark, toggle }
})
