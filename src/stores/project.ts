import { computed, ref, shallowRef, triggerRef } from 'vue'
import { defineStore } from 'pinia'
import { blankData, createDemoProject } from '../core/demo'
import { parseProject, STORAGE_KEY } from '../core/project'
import { uid, type StudioProject } from '../core/types'
import { canvasThemes, normalizeSettings } from '../core/page-settings'
import { useAppearanceStore } from './appearance'

export const useProjectStore = defineStore('project', () => {
  const appearance = useAppearanceStore()
  const project = shallowRef<StudioProject>(createDemoProject(appearance.mode))
  const dirty = ref(false)
  const loadError = ref('')
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved) project.value = parseProject(saved)
    // 仅升级本机旧版的空白 HD 页；之后用户仍可以自由选择尺寸。
    const sizeMigrationKey = 'xutu-studio.blank-full-hd.v1'
    if (localStorage.getItem(sizeMigrationKey) !== '1') {
      let resized = false
      for (const page of project.value.pages) {
        if (
          page.data.pens.length === 0 &&
          !page.data.bkImage &&
          page.data.width === 1280 &&
          page.data.height === 720
        ) {
          page.data.width = 1920
          page.data.height = 1080
          page.data.x = 0
          page.data.y = 0
          page.data.scale = 1
          page.data.origin = { x: 0, y: 0 }
          page.data.center = { x: 0, y: 0 }
          if (page.settings) {
            page.settings.width = 1920
            page.settings.height = 1080
          }
          resized = true
        }
      }
      if (resized) localStorage.setItem(STORAGE_KEY, JSON.stringify(project.value))
      localStorage.setItem(sizeMigrationKey, '1')
    }
    // 更新旧的默认深色，以及黑夜模式下尚无内容的默认空白页。
    // 一次性处理，后续选择浅色背景或自定义背景时保持用户设置。
    const paletteMigrationKey = 'xutu-studio.canvas-palette.v1'
    if (appearance.isDark && localStorage.getItem(paletteMigrationKey) !== '1') {
      let recolored = false
      for (const page of project.value.pages) {
        const emptyDefault =
          !page.data.pens.length &&
          !page.data.bkImage &&
          ['#ffffff', '#1e2635'].includes(page.data.background?.toLowerCase() ?? '') &&
          page.data.width === 1920 &&
          page.data.height === 1080
        const oldDark = page.settings?.theme === 'dark' && page.data.background === '#1e2635'
        if (!emptyDefault && !oldDark) continue
        page.data.background = canvasThemes.dark.background
        if (['#edf0f5', '#29374a'].includes(page.data.gridColor ?? ''))
          page.data.gridColor = canvasThemes.dark.gridColor
        page.settings = normalizeSettings({ ...page.settings, theme: 'dark' }, page.data)
        if (emptyDefault) page.data.grid = false
        recolored = true
      }
      if (recolored) localStorage.setItem(STORAGE_KEY, JSON.stringify(project.value))
      localStorage.setItem(paletteMigrationKey, '1')
    }
  } catch {
    loadError.value = '本地项目读取失败，已打开示例。你可以导入备份文件恢复。'
  }
  const activePage = computed(
    () =>
      project.value.pages.find((p) => p.id === project.value.activePageId) ??
      project.value.pages[0]!,
  )
  const markDirty = () => {
    dirty.value = true
    if (!activePage.value.remote?.unavailable) activePage.value.localDraft = true
    triggerRef(project)
  }
  function setActivePage(id: string) {
    project.value.activePageId = id
    triggerRef(project)
  }
  function save() {
    const savedAt = new Date().toISOString()
    const key = project.value.projectId
      ? STORAGE_KEY + '.remote.' + project.value.projectId
      : STORAGE_KEY
    localStorage.setItem(key, JSON.stringify({ ...project.value, savedAt }))
    project.value.savedAt = savedAt
    triggerRef(project)
    dirty.value = false
  }
  function installRemote(incoming: StudioProject, requestedPage = '') {
    let cached: StudioProject | undefined
    try {
      const json = localStorage.getItem(STORAGE_KEY + '.remote.' + incoming.projectId)
      if (json) cached = parseProject(json)
    } catch {
      loadError.value = '本地草稿读取失败，已读取后台页面。'
    }
    if (cached && cached.projectId === incoming.projectId) {
      if (cached.pages.some((page) => !page.projectPageId))
        incoming.pages = incoming.pages.filter((page) => !!page.projectPageId)
      const drafts = cached.pages.filter((page) => page.localDraft || page.remote?.creationPending)
      incoming.pages = incoming.pages.map((remote) => {
        const draft = drafts.find(
          (page) => page.projectPageId && page.projectPageId === remote.projectPageId,
        )
        return draft && !remote.remote?.unavailable ? { ...draft, remote: remote.remote } : remote
      })
      incoming.pages.push(
        ...cached.pages.filter(
          (page) => !page.projectPageId && !incoming.pages.some((remote) => remote.id === page.id),
        ),
      )
      incoming.assets = cached.assets
      incoming.id = cached.id
      incoming.savedAt = cached.savedAt
    }
    const active =
      incoming.pages.find((page) => page.projectPageId === requestedPage) ??
      incoming.pages.find((page) => page.id === incoming.activePageId) ??
      incoming.pages[0]!
    incoming.activePageId = active.id
    project.value = incoming
    dirty.value = false
  }
  function persistRemote() {
    triggerRef(project)
    save()
  }
  function addPage() {
    const page = {
      id: uid(),
      name: `画布 ${project.value.pages.length + 1}`,
      data: blankData(appearance.mode),
      settings: normalizeSettings({ theme: appearance.mode, followAppearance: true }),
    }
    project.value.pages.push(page)
    project.value.activePageId = page.id
    markDirty()
  }
  function movePage(sourceId: string, targetId: string, after: boolean) {
    const pages = project.value.pages
    const from = pages.findIndex((page) => page.id === sourceId)
    const target = pages.findIndex((page) => page.id === targetId)
    if (from < 0 || target < 0 || from === target) return false
    const to = target + (after ? 1 : 0) - (from < target ? 1 : 0)
    if (from === to) return false
    const reordered = [...pages]
    const [page] = reordered.splice(from, 1)
    reordered.splice(to, 0, page!)
    project.value.pages = reordered
    markDirty()
    return true
  }
  function deletePages(ids: string[]) {
    const targets = new Set(ids)
    const remaining = project.value.pages.filter((page) => !targets.has(page.id))
    const deleted = project.value.pages.length - remaining.length
    // 批量操作一次性提交；任何入口都必须保留至少一张画布。
    if (!deleted || !remaining.length) return 0
    project.value.pages = remaining
    if (!remaining.some((page) => page.id === project.value.activePageId))
      project.value.activePageId = remaining[0]!.id
    markDirty()
    return deleted
  }
  function deletePage(id: string) {
    return deletePages([id])
  }
  return {
    project,
    installRemote,
    persistRemote,
    dirty,
    loadError,
    activePage,
    save,
    addPage,
    deletePage,
    deletePages,
    movePage,
    setActivePage,
    markDirty,
  }
})
