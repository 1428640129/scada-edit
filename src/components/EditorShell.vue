<script setup lang="ts">
import { useDraftClose } from '../core/useUnsavedClose'
import { LockState, pointInRect, type Pen } from '@meta2d/core'
import { pointInLine } from '@meta2d/core/src/diagrams/line/line'
import { computed, h, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import {
  NButton,
  NCheckbox,
  NInput,
  NTooltip,
  NModal,
  NDropdown,
  useMessage,
  useDialog,
} from 'naive-ui'
import AppIcon from './AppIcon.vue'
import PublishedViewer from './PublishedViewer.vue'
import PropertyPanel from './PropertyPanel.vue'
import LayerLibrary from './LayerLibrary.vue'
import { syncProjectAddress } from '../core/project-context'
import { publishedSystemAddress } from '../core/publish-address'
import SymbolThumbnail from './SymbolThumbnail.vue'
import TemplateLibrary from './TemplateLibrary.vue'
import ResourceLibrary from './ResourceLibrary.vue'
import MaterialLibrary from './MaterialLibrary.vue'
import { useMaterialsStore } from '../stores/materials'
import { readConnection } from '../core/auth-session'
import { createLegacyApi } from '../core/legacy-api'
import { createProjectService } from '../core/project-service'
import { clearLibraryDragPreview, getLibraryDragPreview } from '../core/drag-preview'
import ModelLibrary from './ModelLibrary.vue'
import ModelThumbnail from './ModelThumbnail.vue'
import type { ModelKind } from '../core/model-catalog'
import SceneLibrary from './SceneLibrary.vue'
import { createChillerScenePage } from '../core/chiller-scene'
import { createBackgroundScenePage } from '../core/scene-backgrounds'
import { isSoftwareParkBackground } from '../core/software-park-scene'
import { createRealisticScenePage, type RealisticSceneDefinition } from '../core/realistic-scene-pages'
import { createSmartParkPage } from '../core/smart-park-page'
import type { SceneBackground } from '../core/scene-background-catalog'
import {
  createScenePage,
  sceneLayoutOptions,
  type SceneLayoutKind,
  type SceneTemplate,
} from '../core/scenes'
import { normalizeSettings, type PageSettings } from '../core/page-settings'
import { readImageAsset } from '../core/assets'
import { createTemplatePage, type LayoutTemplate } from '../core/templates'
import { useProjectStore } from '../stores/project'
import { useAppearanceStore } from '../stores/appearance'
import { useDataSourceStore } from '../stores/data-source'
import { useAuthStore } from '../stores/auth'
import { useEditor } from '../core/useEditor'
import { CANVAS_ZOOM_STEP } from '../core/canvas-zoom'
import { symbols } from '../core/symbols'
import { parseProject, downloadProject } from '../core/project'
import { usePageTabs } from '../core/usePageTabs'
import { usePageReorder } from '../core/usePageReorder'

const SHOW_PROJECT_TRANSFER = false
const SHOW_PUBLISHED_PAGE_ENTRY = false

const store = useProjectStore()
const pageTabs = usePageTabs(() => store.project)
const { openPages } = pageTabs
const pageTabsElement = ref<HTMLDivElement>()
const appearance = useAppearanceStore()
const dataSource = useDataSourceStore()
const auth = useAuthStore()
const legacyApi = createLegacyApi(readConnection, () => auth.token, { onUnauthorized: auth.expire })
const projectService = createProjectService(legacyApi)
const materials = useMaterialsStore()
const materialBusy = ref(false)
const accountMenuVisible = ref(false)
const accountMenuOptions = computed(() => [
  {
    key: 'account',
    label: auth.displayName || '当前账号',
    disabled: true,
    props: { role: 'menuitem', 'aria-disabled': true },
  },
  { key: 'account-divider', type: 'divider' as const },
  {
    key: 'logout',
    label: '退出登录',
    props: { role: 'menuitem' },
    icon: () => h(AppIcon, { name: 'logout', size: 16 }),
  },
])
function selectAccountMenu(key: string) {
  if (key === 'logout') void auth.logout()
}
const message = useMessage()
const dialog = useDialog()
const publishedViewer = ref<InstanceType<typeof PublishedViewer>>()
function viewPublishedPage() {
  if (backendSaving.value) return
  // Request native fullscreen in this click, before storage or rendering work.
  void publishedViewer.value?.open(publishedSystemAddress(store.project.projectId!, store.activePage.projectPageId!))
  save()
}
const shell = ref<HTMLDivElement>()
const canvas = ref<HTMLDivElement>()
const fileInput = ref<HTMLInputElement>()
const panel = ref('components')
const batchPages = ref(false)
const selectedPageIds = ref<string[]>([])
const showHelp = ref(false)
const renameTarget = ref('')
const renameDraft = ref('')
const showRename = ref(false)
const renameClose = useDraftClose(() => showRename.value, () => renameDraft.value, () => { showRename.value = false })
const documentationDownloading = ref(false)
const error = ref('')
const saveError = ref(false)
const backendSaving = ref(false)
const imageBusy = ref(false)
const assetBusy = ref(false)
const previewFullscreen = ref(false)
const canvasDropPreview = ref({
  show: false,
  x: 0,
  y: 0,
  width: 0,
  height: 0,
  label: '',
  src: '',
  symbolKey: '',
  fallback: 'shapes',
  modelKind: '' as '' | ModelKind,
  modelColor: '',
})
const fullscreenAvailable = computed(
  () => typeof document !== 'undefined' && document.fullscreenEnabled,
)
const componentMenu = ref({
  show: false,
  x: 0,
  y: 0,
  penId: '',
  label: '',
  locked: false,
  group: false,
})
const propertyPanel = ref<{ show: () => void }>()
let saveTimer: number | undefined
// Save before useEditor's disposal hook destroys the canvas.
onBeforeUnmount(() => {
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  save()
})
const editor = useEditor(scheduleSave, {
  previewPadding: () => previewFullscreen.value ? 0 : 24,
  hidePreviewGrid: true,
  notify: (text, failed) => (failed ? message.error(text) : message.info(text)),
  navigate: navigatePreview,
  navigation: () => ({ currentPageId: store.project.activePageId, pages: store.project.pages.map(p => ({ id: p.id, name: p.name, projectPageId: p.projectPageId, unavailable: !!p.remote?.unavailable })) }),
  contextMenu: openComponentMenu,
  inspect: () => propertyPanel.value?.show(),
})
const {
  selected,
  selectedCount,
  layers,
  preview,
  scale,
  pageCenter,
  canUndo,
  canRedo,
  tool,
  panning,
  panReady,
  grid,
  background,
  settings,
} = editor
const parkEffectsAvailable = computed(() => layers.value.some(isSoftwareParkBackground))
watch(preview, (enabled) => {
  closeComponentMenu()
  if (!enabled) void setPreviewFullscreen(false)
})
const nav = [
  { key: 'templates', icon: 'template', label: '模板' },
  { key: 'scenes', icon: 'scene', label: '场景' },
  { key: 'components', icon: 'shapes', label: '组件' },
  { key: 'materials', icon: 'image', label: '素材' },
  { key: 'models', icon: 'model', label: '3D模型' },
  { key: 'charts', icon: 'chart-bar', label: '图表' },
  { key: 'pages', icon: 'file', label: '画布' },
  { key: 'layers', icon: 'layers', label: '图层' },
]
const selectedPages = computed(() =>
  store.project.pages.filter((page) => selectedPageIds.value.includes(page.id)),
)
const allPagesSelected = computed(() => selectedPages.value.length === store.project.pages.length)
function finishPageSelection() {
  batchPages.value = false
  selectedPageIds.value = []
}
function selectPage(id: string, checked: boolean) {
  if (preview.value || !batchPages.value) return
  selectedPageIds.value = checked
    ? [...new Set([...selectedPageIds.value, id])]
    : selectedPageIds.value.filter((selectedId) => selectedId !== id)
}
function selectAllPages(checked: boolean) {
  if (preview.value) return
  selectedPageIds.value = checked ? store.project.pages.map((page) => page.id) : []
}
watch([panel, preview, () => store.project.id], finishPageSelection)

function openPage(fit = false) {
  error.value = store.activePage.remote?.unavailable ?? ''
  editor.open(
    store.activePage.data,
    fit,
    normalizeSettings(store.activePage.settings, store.activePage.data),
  )
  if (error.value) editor.instance.value?.lock(LockState.Disable)
  syncProjectAddress(store.project.projectId ?? '', store.activePage.projectPageId ?? '')
}
function updateSettings(patch: Partial<PageSettings>) {
  if (preview.value) return
  editor.applySettings(patch)
  store.activePage.settings = { ...settings.value }
  snapshot()
  scheduleSave()
}
function scenePage(template: SceneTemplate, theme: 'light' | 'dark', layout: SceneLayoutKind) {
  if (preview.value) return
  snapshot()
  const page = createScenePage(template, theme, layout)
  store.project.pages.push(page)
  store.setActivePage(page.id)
  openPage(true)
  scheduleSave()
  const layoutName = sceneLayoutOptions.find((option) => option.id === layout)!.name
  message.success(`已创建“${template.name} · ${layoutName}”场景，可继续编辑`)
}
function chillerPage() {
  if (preview.value) return
  snapshot()
  const page = createChillerScenePage()
  store.project.pages.push(page)
  store.setActivePage(page.id)
  openPage(true)
  scheduleSave()
  message.success('已创建冷站动态场景，可分别配置叶片和水流')
}
function backgroundScenePage(scene: SceneBackground) {
  if (preview.value) return
  snapshot()
  const page = createBackgroundScenePage(scene)
  store.project.pages.push(page)
  store.setActivePage(page.id)
  openPage(true)
  scheduleSave()
  message.success(`已创建“${scene.name}”场景，可继续添加设备和控件`)
}
function realisticScenePage(scene:RealisticSceneDefinition) {
  if(preview.value)return
  snapshot()
  const page=createRealisticScenePage(scene)
  store.project.pages.push(page);store.setActivePage(page.id);openPage(true);scheduleSave()
  message.success(`已创建“${scene.name}”写实三维场景`)
}
function smartParkPage() {
  if(preview.value)return
  snapshot()
  const page=createSmartParkPage()
  store.project.pages.push(page);store.setActivePage(page.id);openPage(true);scheduleSave()
  message.success('已创建智慧公园三维交互示例，预览时可控制喷灌与灯光')
}
function templatePage(template: LayoutTemplate, theme: 'light' | 'dark') {
  if (preview.value) return
  snapshot()
  const page = createTemplatePage(template, theme)
  store.project.pages.push(page)
  store.setActivePage(page.id)
  openPage(true)
  scheduleSave()
  message.success('已生成新画布，可直接编辑布局')
}
async function uploadBackground(file: File) {
  const pageId = store.project.activePageId
  imageBusy.value = true
  try {
    const asset = await readImageAsset(file)
    if (pageId !== store.project.activePageId || preview.value) return
    await editor.setBackgroundImage(asset.dataUrl)
    snapshot()
    scheduleSave()
  } catch (cause) {
    message.error(cause instanceof Error ? cause.message : '背景上传失败')
  } finally {
    imageBusy.value = false
  }
}
async function clearBackground() {
  await editor.setBackgroundImage('')
  snapshot()
  scheduleSave()
}
async function uploadAsset(file: File) {
  const projectId = store.project.id
  assetBusy.value = true
  try {
    const asset = await readImageAsset(file, true)
    if (projectId !== store.project.id || preview.value) return
    store.project.assets = [...(store.project.assets ?? []), asset]
    scheduleSave()
    message.success('素材已添加，可点击或拖入画布')
  } catch (cause) {
    message.error(cause instanceof Error ? cause.message : '素材上传失败')
  } finally {
    assetBusy.value = false
  }
}
function removeAsset(id: string) {
  store.project.assets = store.project.assets?.filter((asset) => asset.id !== id)
  scheduleSave()
}
function snapshot() {
  if (editor.instance.value && !store.activePage.remote?.unavailable) {
    store.activePage.data = editor.snapshot()
    store.activePage.settings = { ...settings.value }
  }
}
function save(notify = false) {
  window.clearTimeout(saveTimer)
  snapshot()
  try {
    store.save()
    saveError.value = false
    if (notify) message.success('项目已保存到当前浏览器')
    return true
  } catch {
    if (!saveError.value || notify) message.error('本地保存失败，请导出 JSON 备份项目')
    saveError.value = true
    return false
  }
}
async function saveToBackend() {
  if (preview.value || backendSaving.value) return
  if (!save()) return
  if (!store.project.projectId) {
    message.warning('当前项目未关联后台项目，已保存到当前浏览器')
    return
  }
  if (store.activePage.remote?.unavailable) {
    message.error('当前画布未成功读取，不能保存到后台')
    return
  }
  backendSaving.value = true
  try {
    await projectService.publish(
      store.project,
      [store.activePage.id],
      store.project.projectId,
      persistBackendProject,
    )
    message.success('页面已保存并发布')
  } catch (cause) {
    message.error(cause instanceof Error ? cause.message : '后台保存失败')
  } finally {
    backendSaving.value = false
  }
}
function scheduleSave() {
  if (preview.value || store.activePage.remote?.unavailable) return
  store.markDirty()
  window.clearTimeout(saveTimer)
  saveTimer = window.setTimeout(() => save(), 800)
}
const pageReorder = usePageReorder(
  () => preview.value || batchPages.value || store.project.pages.length < 2,
  (sourceId, targetId, after) => {
    if (store.movePage(sourceId, targetId, after)) save()
  },
)
watch([preview, batchPages, () => store.project.id], pageReorder.reset)
function switchPage(id: string) {
  if (id === store.project.activePageId || preview.value) return
  snapshot()
  store.setActivePage(id)
  openPage()
  scheduleSave()
}
function closePageTab(id: string) {
  if (preview.value || openPages.value.length < 2) return
  const index = openPages.value.findIndex((page) => page.id === id)
  if (index < 0) return
  snapshot()
  if (id === store.project.activePageId) {
    const next = openPages.value[index + 1] ?? openPages.value[index - 1]!
    store.setActivePage(next.id)
    openPage()
  }
  pageTabs.close(id)
  save()
}
watch(
  () => [store.project.activePageId, openPages.value.length],
  () =>
    pageTabsElement.value
      ?.querySelector('.page-tab.active')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' }),
  { flush: 'post' },
)
function addPage() {
  snapshot()
  store.addPage()
  openPage()
  panel.value = 'pages'
  scheduleSave()
}
function deletePage(id: string) {
  confirmDeletePages([id])
}
function confirmDeletePages(ids: string[], batch = false) {
  if (preview.value) return
  const projectId = store.project.id
  const targets = store.project.pages.filter((page) => ids.includes(page.id))
  if (!targets.length || targets.length >= store.project.pages.length) return
  const targetIds = targets.map((page) => page.id)
  dialog.warning({
    title: batch ? '批量删除画布' : '删除画布',
    content: () =>
      h('div', { class: 'page-delete-confirm' }, [
        h('p', '将删除以下 ' + targets.length + ' 张画布及其中的全部图形：'),
        h(
          'ul',
          targets.map((page) =>
            h(
              'li',
              { key: page.id },
              String(store.project.pages.findIndex((item) => item.id === page.id) + 1).padStart(
                2,
                '0',
              ) +
                ' · ' +
                (page.name || '未命名画布'),
            ),
          ),
        ),
        h('p', '删除后无法撤销。'),
      ]),
    positiveText: batch ? '确认删除' : '删除',
    negativeText: '取消',
    onPositiveClick() {
      if (preview.value || store.project.id !== projectId) return
      snapshot()
      const previousActive = store.project.activePageId
      const count = store.deletePages(targetIds)
      if (!count) return
      selectedPageIds.value = []
      if (previousActive !== store.project.activePageId) openPage()
      save()
      message.success('已删除 ' + count + ' 张画布')
    },
  })
}
function editPageName(id: string) {
  const page = store.project.pages.find(item => item.id === id)
  if (!page || preview.value || backendSaving.value || page.remote?.unavailable) return
  switchPage(id)
  renameTarget.value = id
  renameDraft.value = page.name
  showRename.value = true
}
function confirmPageName() {
  const name = renameDraft.value.trim()
  if (!name || preview.value || backendSaving.value) return
  if (store.project.activePageId !== renameTarget.value) {
    showRename.value = false
    return
  }
  if (name !== store.activePage.name) {
    renamePage(name)
    save()
  }
  showRename.value = false
}
watch([preview, () => store.project.id], () => { showRename.value = false })
function renamePage(value: string) {
  store.activePage.name = value
  scheduleSave()
}
function persistBackendProject() {
  store.persistRemote()
  syncProjectAddress(store.project.projectId ?? '', store.activePage.projectPageId ?? '')
}
function exportJson() {
  snapshot()
  downloadProject(store.project)
  message.success('项目 JSON 已导出')
}
async function downloadHelpDocument() {
  if (documentationDownloading.value) return
  documentationDownloading.value = true
  try {
    const blob = await legacyApi.blob(
      '/editor/documentation/exportScadaEditorDocumentation',
      {},
      undefined,
      'POST',
    )
    if (!blob.size) throw new Error('操作指南文件为空')
    const objectUrl = window.URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = objectUrl
    link.download = '组态可视化编辑器操作手册.docx'
    document.body.appendChild(link)
    link.click()
    link.remove()
    window.setTimeout(() => window.URL.revokeObjectURL(objectUrl), 0)
    message.success('操作指南下载成功')
  } catch (downloadError) {
    message.error(downloadError instanceof Error ? downloadError.message : '操作指南下载失败')
  } finally {
    documentationDownloading.value = false
  }
}
async function importJson(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  try {
    if (file.size > 10 * 1024 * 1024) throw new Error('项目文件不能超过 10 MB')
    const project = parseProject(await file.text())
    dialog.warning({
      title: '导入项目',
      content: `将打开“${project.name}”（${project.pages.length} 个画布），并替换当前本地项目。需要保留当前项目时，请先导出 JSON。`,
      positiveText: '打开项目',
      negativeText: '取消',
      onPositiveClick() {
        window.clearTimeout(saveTimer)
        finishPageSelection()
        store.project = project
        pageTabs.reset()
        openPage()
        save()
        message.success('项目已导入')
      },
    })
  } catch (cause) {
    message.error(cause instanceof Error ? cause.message : '项目文件读取失败')
  }
}
async function addMaterial(id: string, client?: { x: number; y: number }) {
  if (preview.value || materialBusy.value) return
  const project = store.project
  const page = store.activePage
  const canvasData = editor.instance.value?.store.data
  materialBusy.value = true
  try {
    const asset = await materials.image(id)
    if (
      preview.value ||
      store.project !== project ||
      store.activePage !== page ||
      editor.instance.value?.store.data !== canvasData ||
      !auth.authenticated
    )
      return
    await editor.addImage(asset, client)
  } catch (cause) {
    message.error(cause instanceof Error ? cause.message : '素材添加失败')
  } finally {
    materialBusy.value = false
  }
}
function previewDimensions(width = 160, height = 120) {
  const zoom = editor.instance.value?.store.data.scale ?? 1
  const ratio = Math.min(1, 320 / width, 240 / height)
  return {
    width: Math.max(48, Math.round(width * ratio * zoom)),
    height: Math.max(36, Math.round(height * ratio * zoom)),
  }
}
function updateCanvasDropPreview(event: DragEvent) {
  event.preventDefault()
  const info = getLibraryDragPreview()
  if (!info || preview.value || error.value) {
    canvasDropPreview.value.show = false
    return
  }
  if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
  const target = event.currentTarget
  if (!(target instanceof HTMLElement)) return
  const bounds = target.getBoundingClientRect()
  const size = previewDimensions(info.width, info.height)
  canvasDropPreview.value = {
    show: true,
    x: event.clientX - bounds.left - size.width / 2,
    y: event.clientY - bounds.top - size.height / 2,
    width: size.width,
    height: size.height,
    label: info.label,
    src: info.src ?? '',
    symbolKey: info.symbolKey ?? '',
    fallback: info.fallback ?? 'shapes',
    modelKind: info.modelKind ?? '',
    modelColor: info.modelColor ?? '',
  }
}
function hideCanvasDropPreview(event?: DragEvent) {
  const target = event?.currentTarget
  if (
    target instanceof HTMLElement &&
    event?.relatedTarget instanceof Node &&
    target.contains(event.relatedTarget)
  )
    return
  canvasDropPreview.value.show = false
}
function drop(event: DragEvent) {
  hideCanvasDropPreview()
  clearLibraryDragPreview()
  const materialId = event.dataTransfer?.getData('application/x-scada-material')
  if (materialId) {
    void addMaterial(materialId, { x: event.clientX, y: event.clientY })
    return
  }
  const assetId = event.dataTransfer?.getData('application/x-xutu-asset')
  const asset = store.project.assets?.find((a) => a.id === assetId)
  if (asset) void editor.addImage(asset, { x: event.clientX, y: event.clientY })
  const key = event.dataTransfer?.getData('application/x-xutu-symbol')
  if (key && symbols.some((s) => s.key === key))
    void editor.addSymbol(key, { x: event.clientX, y: event.clientY })
}
function closeComponentMenu() {
  componentMenu.value.show = false
}
function closeComponentMenuFromWindow(event: MouseEvent) {
  if (event.target instanceof Element && event.target.closest('.component-context-menu')) return
  closeComponentMenu()
}
function selectContextComponent() {
  const id = componentMenu.value.penId
  if (!id || preview.value) return false
  editor.select(id)
  return true
}
function hitComponent(event: MouseEvent) {
  const meta = editor.instance.value
  if (!meta || preview.value) return
  const bounds = meta.canvas.externalElements.getBoundingClientRect()
  const point = { x: event.clientX - bounds.left, y: event.clientY - bounds.top }
  meta.canvas.calibrateMouse(point)
  const pens = meta.store.data.pens as Pen[]
  for (let index = pens.length - 1; index >= 0; index--) {
    const pen = pens[index]
    if (
      !pen?.id ||
      pen.visible === false ||
      pen.calculative?.visible === false ||
      pen.calculative?.inView === false
    )
      continue
    const hit = pen.type
      ? pointInLine(point, pen)
      : !!pen.calculative?.worldRect && pointInRect(point, pen.calculative.worldRect)
    if (hit) return pen
  }
}
function openComponentMenu(event: MouseEvent) {
  const pen = hitComponent(event)
  if (!pen?.id || preview.value) {
    closeComponentMenu()
    return false
  }
  editor.select(pen.id)
  componentMenu.value = {
    show: true,
    x: Math.max(8, Math.min(event.clientX, window.innerWidth - 156)),
    y: Math.max(8, Math.min(event.clientY, window.innerHeight - 244)),
    penId: pen.id,
    label: String((pen as { label?: string }).label || pen.text || pen.name || '组件'),
    locked: pen.locked !== undefined && pen.locked !== LockState.None,
    group: pen.name === 'combine' || !!pen.children?.length,
  }
  return true
}
function duplicateContextComponent() {
  if (componentMenu.value.locked || !selectContextComponent()) return
  closeComponentMenu()
  void editor.duplicate()
}
function moveContextComponent(edge: 'front' | 'back') {
  if (componentMenu.value.locked || !selectContextComponent()) return
  closeComponentMenu()
  if (edge === 'front') editor.moveToFront()
  else editor.moveToBack()
}
function ungroupContextComponent() {
  if (componentMenu.value.locked || !componentMenu.value.group || !selectContextComponent()) return
  const id = componentMenu.value.penId
  closeComponentMenu()
  editor.ungroup(id)
}
function toggleContextComponentLock() {
  const id = componentMenu.value.penId
  if (!id || preview.value) return
  if (!componentMenu.value.locked) editor.select(id)
  closeComponentMenu()
  editor.toggleLock(id)
}
function deleteContextComponent() {
  if (componentMenu.value.locked) return
  const id = componentMenu.value.penId
  closeComponentMenu()
  if (!id || preview.value) return
  editor.select(id)
  editor.remove()
}
function refitAfterFullscreenChange() {
  window.setTimeout(() => { if (preview.value) editor.fit() }, 80)
}
function fullscreenChange() {
  const owned = document.fullscreenElement === shell.value
  if (owned === previewFullscreen.value) return
  previewFullscreen.value = owned
  refitAfterFullscreenChange()
}
async function setPreviewFullscreen(enabled: boolean) {
  const target = shell.value
  if (enabled) {
    if (!preview.value) return
    if (!fullscreenAvailable.value || !target?.requestFullscreen) {
      message.warning('当前浏览器不支持全屏预览')
      return
    }
    try {
      await target.requestFullscreen()
      previewFullscreen.value = true
      refitAfterFullscreenChange()
    } catch (cause) {
      message.error(cause instanceof Error ? cause.message : '全屏预览打开失败')
    }
    return
  }
  if (document.fullscreenElement === target) {
    try {
      await document.exitFullscreen()
    } catch {
      previewFullscreen.value = false
    }
  } else {
    previewFullscreen.value = false
  }
}
function togglePreviewFullscreen() {
  void setPreviewFullscreen(!previewFullscreen.value)
}
function togglePreview() {
  if (!preview.value) save()
  editor.togglePreview()
  void setPreviewFullscreen(preview.value)
}
function playSelectedAnimation() {
  const id = selected.value?.id
  if (!id) return
  if (!preview.value) save()
  editor.playAnimation(id)
}
function navigatePreview(id: string) {
  if (!preview.value || id === store.project.activePageId) return
  if (!store.project.pages.some((page) => page.id === id)) {
    message.error('目标画布不存在，请重新配置事件')
    return
  }
  editor.togglePreview()
  snapshot()
  store.setActivePage(id)
  openPage()
  editor.togglePreview()
}
function keydown(event: KeyboardEvent) {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
    event.preventDefault()
    void saveToBackend()
  }
  if (event.key === 'Escape') {
    closeComponentMenu()
    editor.setTool('select')
  }
}
function beforeUnload(event: BeforeUnloadEvent) {
  if (store.dirty) save()
  if (store.dirty) {
    event.preventDefault()
    event.returnValue = ''
  }
}
onMounted(() => {
  try {
    editor.mount(canvas.value!)
    openPage(!store.project.savedAt)
    if (store.loadError) message.warning(store.loadError, { duration: 6000 })
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '画布初始化失败'
  }
  window.addEventListener('keydown', keydown)
  window.addEventListener('mousedown', closeComponentMenuFromWindow, true)
  window.addEventListener('beforeunload', beforeUnload)
  document.addEventListener('fullscreenchange', fullscreenChange)
})
onBeforeUnmount(() => {
  window.clearTimeout(saveTimer)
  window.removeEventListener('keydown', keydown)
  window.removeEventListener('mousedown', closeComponentMenuFromWindow, true)
  window.removeEventListener('beforeunload', beforeUnload)
  document.removeEventListener('fullscreenchange', fullscreenChange)
  void setPreviewFullscreen(false)
})
</script>

<template>
  <div
    ref="shell"
    class="studio-shell"
    data-testid="editor-shell"
    :class="{ 'is-preview': preview, 'is-preview-fullscreen': previewFullscreen }"
  >
    <header class="topbar">
      <div class="brand">
        <div class="brand-mark"><AppIcon name="layers" :size="24" /></div>
        <strong>组态<span>Scada</span></strong
        ><span class="edition">工作台</span>
      </div>
      <div class="header-actions">
        <NTooltip>
          <template #trigger>
            <NButton
              quaternary
              class="theme-toggle"
              :aria-label="appearance.isDark ? '切换到浅色模式' : '切换到黑夜模式'"
              @click="appearance.toggle"
            >
              <template #icon
                ><AppIcon :name="appearance.isDark ? 'sun' : 'moon'" :size="17"
              /></template>
              {{ appearance.isDark ? '浅色' : '黑夜' }}
            </NButton>
          </template>
          {{ appearance.isDark ? '切换到浅色模式' : '切换到黑夜模式' }}
        </NTooltip>
        <template v-if="SHOW_PROJECT_TRANSFER">
          <NButton quaternary :disabled="preview" @click="fileInput?.click()"
            ><template #icon><AppIcon name="upload" :size="16" /></template>导入</NButton
          ><NButton quaternary @click="exportJson"
            ><template #icon><AppIcon name="download" :size="16" /></template>导出</NButton
          ><span class="divider"></span>
        </template>
        <NButton
          secondary
          :disabled="preview || backendSaving"
          :loading="backendSaving"
          @click="saveToBackend"
          ><template #icon><AppIcon name="save" :size="16" /></template>保存</NButton
        ><NButton
          v-if="SHOW_PUBLISHED_PAGE_ENTRY && store.project.projectId && store.activePage.projectPageId && store.activePage.remote?.deployStatus === '1'"
          quaternary
          @click="viewPublishedPage"
          :disabled="backendSaving"
          >查看页面</NButton
        ><NButton
          type="primary"
          :disabled="!!store.activePage.remote?.unavailable"
          @click="togglePreview"
          ><template #icon><AppIcon :name="preview ? 'back' : 'eye'" :size="16" /></template
          >{{ preview ? '返回编辑' : '预览' }}</NButton
        >
      </div>
      <input
        ref="fileInput"
        type="file"
        accept=".json,application/json"
        hidden
        @change="importJson"
      />
    </header>

    <div class="workspace">
      <nav class="rail" aria-label="编辑器导航">
        <div class="rail-main">
          <button
            v-for="item in nav"
            :key="item.key"
            :class="{ active: panel === item.key }"
            :aria-label="item.label + '面板'"
            @click="panel = item.key"
          >
            <AppIcon :name="item.icon" :size="21" /><span>{{ item.label }}</span>
          </button>
        </div>
        <button aria-label="使用帮助" @click="showHelp = true">
          <AppIcon name="help" :size="21" /><span>帮助</span>
        </button>
        <NDropdown
          v-model:show="accountMenuVisible"
          trigger="click"
          placement="right-end"
          :options="accountMenuOptions"
          :menu-props="() => ({ role: 'menu', 'aria-label': '用户菜单' })"
          @select="selectAccountMenu"
        >
          <button
            type="button"
            class="avatar"
            aria-label="用户菜单"
            aria-haspopup="menu"
            :aria-expanded="accountMenuVisible"
            :title="auth.displayName + (auth.error ? ' · ' + auth.error : '')"
          >
            XT
          </button>
        </NDropdown>
      </nav>

      <aside class="library">
        <div class="panel-heading">
          <strong
            >{{ nav.find((n) => n.key === panel)?.label
            }}{{
              ['components', 'charts', 'materials', 'models', 'scenes'].includes(panel)
                ? '库'
                : '管理'
            }}</strong
          >
        </div>
        <TemplateLibrary v-if="panel === 'templates'" :disabled="preview" @create="templatePage" />
        <SceneLibrary v-else-if="panel === 'scenes'" :disabled="preview" :park-effects-available="parkEffectsAvailable" @apply-park-effects="editor.applyParkEffects" @create="scenePage" @chiller="chillerPage" @background="backgroundScenePage" @realistic="realisticScenePage" @smart-park="smartParkPage" />
        <ModelLibrary
          v-else-if="panel === 'models'"
          :disabled="preview"
          @symbol="editor.addSymbol"
        />
        <MaterialLibrary
          v-else-if="panel === 'materials'"
          :assets="store.project.assets ?? []"
          :disabled="preview"
          :busy="assetBusy || materialBusy"
          @material="addMaterial"
          @image="editor.addImage"
          @upload="uploadAsset"
          @remove="removeAsset"
        />
        <ResourceLibrary
          v-else-if="panel === 'components' || panel === 'charts'"
          :scope="panel === 'charts' ? 'charts' : 'components'"
          :disabled="preview"
          @symbol="editor.addSymbol"
        />
        <template v-else-if="panel === 'pages'">
          <div class="page-selection-toolbar">
            <template v-if="batchPages">
              <NCheckbox
                :checked="allPagesSelected"
                :indeterminate="selectedPages.length > 0 && !allPagesSelected"
                :disabled="preview"
                aria-label="全选画布"
                @update:checked="selectAllPages"
                >全选</NCheckbox
              >
              <NButton text size="small" @click="finishPageSelection">完成</NButton>
            </template>
            <template v-else>
              <span>共 {{ store.project.pages.length }} 张画布</span>
              <NButton
                text
                size="small"
                :disabled="preview || store.project.pages.length < 2"
                @click="batchPages = true"
              >
                <template #icon><AppIcon name="check-square" :size="15" /></template>多选
              </NButton>
            </template>
          </div>
          <div v-if="batchPages" class="page-batch-actions">
            <div>
              <span>已选 {{ selectedPages.length }} 张</span>
              <NButton
                type="error"
                secondary
                size="small"
                aria-label="删除选中画布"
                :disabled="preview || !selectedPages.length || allPagesSelected"
                @click="confirmDeletePages(selectedPageIds, true)"
                ><template #icon><AppIcon name="trash" :size="14" /></template>删除选中</NButton
              >
            </div>
            <p v-if="allPagesSelected">至少保留一张画布，请取消勾选一项。</p>
          </div>
          <div
            class="page-list"
            @dragover="pageReorder.over($event, 'y')"
            @dragleave="pageReorder.leave"
            @drop="pageReorder.drop($event, 'y')"
          >
            <div
              v-for="page in store.project.pages"
              :key="page.id"
              class="page-row"
              :data-page-id="page.id"
              :class="[
                {
                  active: page.id === store.project.activePageId,
                  'is-checked': batchPages && selectedPageIds.includes(page.id),
                },
                pageReorder.classes(page.id, 'y'),
              ]"
              @dragstart="pageReorder.start($event, page.id)"
              @dragend="pageReorder.reset"
            >
              <NCheckbox
                v-if="batchPages"
                class="page-checkbox"
                :checked="selectedPageIds.includes(page.id)"
                :disabled="preview"
                :aria-label="'选择画布 ' + page.name"
                @update:checked="selectPage(page.id, $event)"
              />
              <button
                class="page-open"
                :disabled="preview"
                :draggable="!preview && !batchPages && store.project.pages.length > 1"
                :title="(page.name || '未命名画布') + ' · 拖动调整顺序'"
                @click="
                  batchPages
                    ? selectPage(page.id, !selectedPageIds.includes(page.id))
                    : switchPage(page.id)
                "
              >
                <AppIcon v-if="!batchPages" name="file" :size="17" /><span>{{
                  page.name || '未命名画布'
                }}</span></button
              ><button
                v-if="!batchPages"
                class="edit-page"
                :disabled="preview || backendSaving || !!page.remote?.unavailable"
                :aria-label="'编辑画布名称 ' + (page.name || '未命名画布')"
                title="编辑画布名称"
                @click.stop="editPageName(page.id)"
              >
                <AppIcon name="edit" :size="14" />
              </button><button
                v-if="!batchPages"
                class="delete-page"
                :disabled="preview || store.project.pages.length < 2"
                :aria-label="'删除画布 ' + page.name"
                @click="deletePage(page.id)"
              >
                <AppIcon name="trash" :size="14" />
              </button>
            </div>
          </div>
          <div class="panel-padding">
            <NButton dashed block :disabled="preview" @click="addPage"
              ><template #icon><AppIcon name="plus" :size="16" /></template>新增画布</NButton
            >
          </div></template
        >
        <LayerLibrary
          v-else-if="panel === 'layers'"
          :key="store.activePage.id"
          :layers="layers"
          :selected-id="selected?.id"
          :disabled="preview"
          @select="editor.select"
          @move="editor.moveLayer"
        />
      </aside>

      <main class="editor-main">
        <div class="canvas-toolbar">
          <div class="tool-group">
            <NTooltip trigger="hover">
              <template #trigger
                ><button
                  class="tool-button"
                  :class="{ selected: tool === 'pan' }"
                  :disabled="preview && !settings.previewPan"
                  :aria-pressed="tool === 'pan'"
                  aria-label="平移画布"
                  @click="editor.setTool('pan')"
                >
                  <AppIcon name="hand" /></button
              ></template>
              平移画布 · 空格临时切换 · 中键或右键拖动 </NTooltip
            ><span class="divider"></span
            ><button
              class="tool-button"
              :disabled="!canUndo || preview"
              aria-label="撤销"
              title="撤销 Ctrl+Z"
              @click="editor.undo"
            >
              <AppIcon name="undo" /></button
            ><button
              class="tool-button"
              :disabled="!canRedo || preview"
              aria-label="重做"
              title="重做 Ctrl+Shift+Z"
              @click="editor.redo"
            >
              <AppIcon name="redo" /></button
            ><span class="divider"></span
            ><button
              class="tool-button"
              :disabled="!selected || preview"
              aria-label="复制图形"
              title="复制图形"
              @click="editor.duplicate"
            >
              <AppIcon name="copy" :size="17" /></button
            ><button
              class="tool-button"
              :disabled="!selected || preview"
              aria-label="删除图形"
              title="删除图形"
              @click="editor.remove"
            >
              <AppIcon name="trash" :size="17" />
            </button>
          </div>
          <div class="canvas-context">
            <button
              class="tool-button"
              :class="{ selected: settings.ruler }"
              :disabled="preview"
              aria-label="切换标尺"
              title="标尺"
              @click="updateSettings({ ruler: !settings.ruler })"
            >
              <AppIcon name="ruler" :size="17" />
            </button>
            <span class="divider"></span>
            <span class="mode-badge" :class="{ live: preview }"
              ><span class="status-dot"></span
              >{{
                preview ? (dataSource.config.mode === 'demo' ? '模拟预览' : '实时预览') : '编辑模式'
              }}</span
            ><button
              v-if="preview"
              class="tool-button"
              :class="{ selected: previewFullscreen }"
              :disabled="!fullscreenAvailable"
              :aria-label="previewFullscreen ? '退出全屏预览' : '全屏预览'"
              :title="fullscreenAvailable ? (previewFullscreen ? '退出全屏预览' : '全屏预览') : '当前浏览器不支持全屏'"
              @click="togglePreviewFullscreen"
            >
              <AppIcon :name="previewFullscreen ? 'fullscreen-exit' : 'fullscreen'" :size="17" />
            </button>
            <button
              :disabled="preview && !settings.previewZoom"
              class="tool-button"
              aria-label="适应画布"
              title="适应画布"
              @click="editor.fit"
            >
              <AppIcon name="fit" :size="17" />
            </button>
          </div>
        </div>

        <div
          class="canvas-wrap"
          :class="{
            'has-ruler': settings.ruler && !preview,
            'dark-sheet': settings.theme === 'dark',
          }"
          @dragover="updateCanvasDropPreview"
          @dragleave="hideCanvasDropPreview"
          @drop.capture.prevent.stop="drop"
        >
          <div
            ref="canvas"
            class="meta2d-canvas"
            :class="{ 'is-pan-ready': panReady, 'is-panning': panning }"
            data-testid="meta2d-canvas"
          ></div>
          <div
            v-if="canvasDropPreview.show"
            class="canvas-drop-preview"
            :class="{ 'has-image': !!canvasDropPreview.src }"
            :style="{
              left: canvasDropPreview.x + 'px',
              top: canvasDropPreview.y + 'px',
              width: canvasDropPreview.width + 'px',
              height: canvasDropPreview.height + 'px',
            }"
          >
            <img v-if="canvasDropPreview.src" :src="canvasDropPreview.src" alt="" />
            <ModelThumbnail
              v-else-if="canvasDropPreview.modelKind"
              :kind="canvasDropPreview.modelKind"
              :color="canvasDropPreview.modelColor"
            />
            <SymbolThumbnail
              v-else-if="canvasDropPreview.symbolKey"
              :symbol-key="canvasDropPreview.symbolKey"
              :fallback="canvasDropPreview.fallback"
            />
            <span v-else>{{ canvasDropPreview.label }}</span>
          </div>
          <div v-if="error" class="canvas-error" style="z-index: 30; pointer-events: auto">
            <h3>画布暂时无法加载</h3>
            <p>{{ error }}</p>
          </div>
          <div
            v-if="!layers.length && !error"
            class="canvas-empty"
            :style="{ left: pageCenter.x + 'px', top: pageCenter.y + 'px' }"
          >
            <div class="empty-symbol"><AppIcon name="shapes" :size="32" /></div>
            <h2>让想法成为画面</h2>
            <p>从左侧拖入第一个组件，开始设计你的画布</p>
          </div>
          <div class="canvas-caption">
            <AppIcon name="file" :size="13" />{{ store.activePage.name || '未命名画布' }} ·
            {{ settings.width }} × {{ settings.height }}
          </div>
          <div class="zoom-control">
            <button
              :disabled="preview && !settings.previewZoom"
              aria-label="缩小"
              @click="editor.zoom(scale - CANVAS_ZOOM_STEP)"
            >
              <AppIcon name="minus" :size="15" /></button
            ><button
              :disabled="preview && !settings.previewZoom"
              class="zoom-number"
              aria-label="重置缩放"
              @click="editor.zoom(1)"
            >
              {{ Math.round(scale * 100) }}%</button
            ><button
              :disabled="preview && !settings.previewZoom"
              aria-label="放大"
              @click="editor.zoom(scale + CANVAS_ZOOM_STEP)"
            >
              <AppIcon name="plus" :size="15" /></button
            ><span class="divider"></span
            ><button
              :disabled="preview && !settings.previewZoom"
              aria-label="缩放适应画布"
              @click="editor.fit"
            >
              <AppIcon name="fit" :size="15" />
            </button>
            <button v-if="previewFullscreen" aria-label="返回编辑" title="返回编辑（Esc 可退出全屏）" @click="togglePreview">
              <AppIcon name="fullscreen-exit" :size="15" />
            </button>
          </div>
          <div
            v-if="componentMenu.show"
            class="component-context-menu"
            :style="{ left: componentMenu.x + 'px', top: componentMenu.y + 'px' }"
            role="menu"
            @mousedown.stop
            @click.stop
            @contextmenu.prevent.stop
          >
            <button
              type="button"
              role="menuitem"
              :disabled="componentMenu.locked"
              :aria-label="'复制 ' + componentMenu.label"
              :title="'复制 ' + componentMenu.label"
              @click="duplicateContextComponent"
            >
              <AppIcon name="copy" :size="15" />
              <span>复制</span>
            </button>
            <button
              type="button"
              role="menuitem"
              :disabled="componentMenu.locked"
              :aria-label="'置顶 ' + componentMenu.label"
              :title="'置顶 ' + componentMenu.label"
              @click="moveContextComponent('front')"
            >
              <AppIcon name="layers" :size="15" />
              <span>置顶</span>
            </button>
            <button
              type="button"
              role="menuitem"
              :disabled="componentMenu.locked"
              :aria-label="'置底 ' + componentMenu.label"
              :title="'置底 ' + componentMenu.label"
              @click="moveContextComponent('back')"
            >
              <AppIcon name="layers" :size="15" />
              <span>置底</span>
            </button>
            <button
              v-if="componentMenu.group"
              type="button"
              role="menuitem"
              :disabled="componentMenu.locked"
              :aria-label="'取消分组 ' + componentMenu.label"
              :title="'取消分组 ' + componentMenu.label"
              @click="ungroupContextComponent"
            >
              <AppIcon name="shapes" :size="15" />
              <span>取消分组</span>
            </button>
            <span class="component-context-divider" aria-hidden="true"></span>
            <button
              type="button"
              role="menuitem"
              :aria-label="(componentMenu.locked ? '解锁 ' : '锁定 ') + componentMenu.label"
              :title="(componentMenu.locked ? '解锁 ' : '锁定 ') + componentMenu.label"
              @click="toggleContextComponentLock"
            >
              <AppIcon name="lock" :size="15" />
              <span>{{ componentMenu.locked ? '解锁' : '锁定' }}</span>
            </button>
            <button
              type="button"
              class="danger"
              role="menuitem"
              :disabled="componentMenu.locked"
              :aria-label="'删除 ' + componentMenu.label"
              :title="'删除 ' + componentMenu.label"
              @click="deleteContextComponent"
            >
              <AppIcon name="trash" :size="15" />
              <span>删除</span>
            </button>
          </div>
        </div>
        <div
          ref="pageTabsElement"
          class="page-tabs"
          @dragover="pageReorder.over($event, 'x')"
          @dragleave="pageReorder.leave"
          @drop="pageReorder.drop($event, 'x')"
        >
          <div
            v-for="page in openPages"
            :key="page.id"
            class="page-tab"
            :data-page-id="page.id"
            :class="[
              { active: page.id === store.project.activePageId },
              pageReorder.classes(page.id, 'x'),
            ]"
            @dragstart="pageReorder.start($event, page.id)"
            @dragend="pageReorder.reset"
          >
            <button
              class="page-tab-trigger"
              :class="{ active: page.id === store.project.activePageId }"
              :disabled="preview"
              :draggable="!preview && !batchPages && openPages.length > 1"
              :title="(page.name || '未命名画布') + ' · 拖动调整顺序'"
              @click="switchPage(page.id)"
            >
              <AppIcon name="file" :size="14" /><span>{{ page.name || '未命名画布' }}</span>
            </button>
            <button
              class="edit-page"
              :disabled="preview || backendSaving || !!page.remote?.unavailable"
              :aria-label="'编辑画布名称 ' + (page.name || '未命名画布')"
              title="编辑画布名称"
              @click.stop="editPageName(page.id)"
            >
              <AppIcon name="edit" :size="13" />
            </button>
            <button
              class="close-tab"
              :disabled="preview || openPages.length < 2"
              :aria-label="'关闭画布标签 ' + (page.name || '未命名画布')"
              :title="
                openPages.length < 2 ? '至少保留一个打开的画布' : '关闭标签，可从画布管理重新打开'
              "
              @click.stop="closePageTab(page.id)"
            >
              <AppIcon name="x" :size="13" />
            </button>
          </div>
          <button class="add-tab" :disabled="preview" aria-label="新增画布" @click="addPage">
            <AppIcon name="plus" :size="17" />
          </button>
        </div>
      </main>

      <PropertyPanel
        ref="propertyPanel"
        :targets="
          layers.map((p) => ({
            id: p.id || '',
            label: (p.label || p.text || p.name || '未命名组件') + ' · ' + p.id?.slice(-4),
          }))
        "
        :pages="store.project.pages"
        @play-animation="playSelectedAnimation"
        @pause-animations="editor.pauseAnimations"
        @resume-animations="editor.resumeAnimations"
        @stop-animations="editor.stopAnimations"
        :pen="selected"
        :count="selectedCount"
        :page-name="store.activePage.name"
        :grid="grid"
        :background="background"
        :preview="preview"
        :settings="settings"
        :background-image="store.activePage.data.bkImage"
        :image-busy="imageBusy"
        @settings="updateSettings"
        @image="uploadBackground"
        @clear-image="clearBackground"
        @update="editor.update"
        @rename-page="renamePage"
        @grid="editor.setGrid"
        @background="editor.setBackground"
        @remove="editor.remove"
        @duplicate="editor.duplicate"
      />
    </div>
    <footer class="statusbar">
      <div>
        <span class="status-dot"></span
        >{{
          preview
            ? dataSource.config.mode === 'demo'
              ? '模拟数据运行中'
              : 'MQTT · ' + dataSource.statusText
            : '编辑器就绪'
        }}<span class="status-separator">/</span>{{ layers.length }} 个图形<span
          v-if="selectedCount"
          class="selection-count"
          >已选择 {{ selectedCount }} 个</span
        >
      </div>
      <div class="status-hint">
        {{
          tool === 'pan'
            ? '拖动画布 · Esc 返回选择工具'
            : '拖动空白处平移 · Ctrl + 拖动框选 · 空格 + 拖动'
        }}
      </div>
    </footer>
  </div>
  <PublishedViewer ref="publishedViewer" />
  <NModal
    :show="showRename"
    @update:show="!$event && renameClose.requestClose()"
    preset="card"
    title="编辑画布名称"
    style="width: 380px; max-width: 90vw"
  >
    <form @submit.prevent="confirmPageName">
      <NInput
        v-model:value="renameDraft"
        :input-props="{ 'aria-label': '新画布名称' }"
        placeholder="请输入画布名称"
        autofocus
      />
      <div class="page-rename-actions">
        <NButton @click="renameClose.requestClose">取消</NButton>
        <NButton attr-type="submit" type="primary" :disabled="!renameDraft.trim() || backendSaving">确定</NButton>
      </div>
    </form>
  </NModal>
  <NModal
    v-model:show="showHelp"
    preset="card"
    title="开始使用组态Scada"
    style="width: 520px; max-width: 90vw"
    ><div class="help-content">
      <div v-if="false" class="help-actions">
        <NButton
          secondary
          type="primary"
          size="small"
          :loading="documentationDownloading"
          @click="downloadHelpDocument"
        >
          <template #icon><AppIcon name="download" :size="15" /></template>
          下载文档
        </NButton>
      </div>
      <p>这是一个通用组态编辑器底座，可用于设备监控、工艺流程和其他可视化场景。</p>
      <dl>
        <dt>组件与属性</dt>
        <dd>
          点击或拖拽组件到画布，左键双击组件打开属性设置；可修改样式、绑定点位、动画和事件。属性窗口标题栏可切换弹窗或右侧栏。
        </dd>
        <dt>移动画布</dt>
        <dd>
          拖动空白处可平移画布；手形工具、空格 +
          拖动、中键或右键拖动也可平移。选择工具下拖动组件仍然移动组件，Ctrl +
          拖动空白处可框选，点击“适应画布”可重新居中。预览时由“允许移动画布”控制。
        </dd>
        <dt>多画布</dt>
        <dd>
          底部标签可切换画布，点击 ×
          关闭标签；点击名称旁的编辑按钮可修改名称，从“画布”面板可重新打开、新增或删除画布。
        </dd>
        <dt>数据与预览</dt>
        <dd>
          支持演示点位和原系统
          MQTT。选中组件后，在属性的「数据」中按网关或设备选择点位；预览接收实时数据，允许写入的控件可下发指令，退出恢复设计值。
        </dd>
        <dt>保存与备份</dt>
        <dd>编辑后自动保存到当前浏览器；点击「保存」或按 Ctrl+S，会同步当前画布到后台并自动发布；发布后可登录发布端查看运行页面。</dd>
        <dt>快捷键</dt>
        <dd>选中组件或素材后，方向键移动 1px，Shift + 方向键移动 5px，Ctrl / Command + 方向键移动 10px。画布内 Ctrl+C / V 复制粘贴，Ctrl+Z 撤销，Delete 删除。Ctrl+S 保存当前画布。</dd>
      </dl>
    </div></NModal
  >
</template>
