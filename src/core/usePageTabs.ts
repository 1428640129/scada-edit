import { computed, ref, watch } from 'vue'
import type { StudioProject } from './types'

const STORAGE_KEY = 'xutu-studio.open-pages.v1'

// 打开的标签是本机界面状态，画布内容仍由项目保存。
export function usePageTabs(project: () => StudioProject) {
  const openPageIds = ref<string[]>([])
  let projectId = project().id
  function reconcile() {
    const current = project()
    const valid = new Set(current.pages.map((page) => page.id))
    const ids = [...new Set(openPageIds.value)].filter((id) => valid.has(id))
    if (valid.has(current.activePageId) && !ids.includes(current.activePageId))
      ids.push(current.activePageId)
    if (!ids.length && current.pages[0]) ids.push(current.pages[0].id)
    openPageIds.value = ids
  }
  function restore() {
    projectId = project().id
    openPageIds.value = project().pages.map((page) => page.id)
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
      if (saved?.projectId === projectId && Array.isArray(saved.ids))
        openPageIds.value = saved.ids.filter((id: unknown): id is string => typeof id === 'string')
    } catch {
      // 标签偏好不可用时打开项目内画布。
    }
    reconcile()
  }
  function reset() {
    projectId = project().id
    openPageIds.value = project().pages.map((page) => page.id)
    reconcile()
  }
  restore()
  watch(
    () =>
      JSON.stringify([
        project().id,
        project().activePageId,
        project().pages.map((page) => page.id),
      ]),
    () => {
      if (project().id !== projectId) restore()
      else reconcile()
    },
    { flush: 'sync' },
  )
  watch(openPageIds, (ids) => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ projectId: project().id, ids }))
    } catch {
      // 关闭和重新打开标签在当前会话中仍然可用。
    }
  })
  const openPages = computed(() => {
    const ids = new Set(openPageIds.value)
    // 标签只保存打开状态；显示顺序与项目中的画布管理共用。
    return project().pages.filter((page) => ids.has(page.id))
  })
  function close(id: string) {
    if (openPages.value.length < 2 || project().activePageId === id) return
    openPageIds.value = openPageIds.value.filter((openId) => openId !== id)
  }
  return { openPages, close, reset }
}
