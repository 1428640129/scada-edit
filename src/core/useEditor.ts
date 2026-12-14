import type { MenuContext } from './menu'
import { installCanvasBounds } from './canvas-bounds'
import { confineCanvasRect } from './canvas-geometry'
import {
  createLayerGroup,
  deleteLayerSelection,
  restoreLayerHistory,
  duplicateLayerSelection,
  layerPositionPatch,
  layerWorldRect,
  moveLayer as moveLayerAction,
  relativeLayerRect,
  reorderLayer,
  ungroupLayer,
} from './layer-actions'
import type { LayerMove } from './layer-tree'
import { installCanvasPan } from './canvas-pan'
import { installCanvasKeyboard } from './canvas-keyboard'
import { CANVAS_ZOOM_MIN, CANVAS_ZOOM_MAX, CANVAS_ZOOM_STEP, installCanvasZoom } from './canvas-zoom'
import { computed, getCurrentInstance, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { Meta2d, LockState, EditType, deepClone, pointInRect, type Meta2dData, type Pen } from '@meta2d/core'
import { registerSymbols, createSymbol } from './symbols'
import { useDataSourceStore } from '../stores/data-source'
import { bindingPatch } from './point-protocol'
import { uid, type StudioPen } from './types'
import { normalizeSettings, canvasThemes, type PageSettings } from './page-settings'
import type { ImageAsset } from './assets'
import type { MaterialImage } from './materials'
import { useMaterialsStore } from '../stores/materials'
import { useAppearanceStore } from '../stores/appearance'
import { registerWidgetRenderer } from './widget-renderer'
import { createBehaviorRuntime, type RuntimeOptions } from './behavior-runtime'
import { isSoftwareParkBackground, softwareParkEffectAdditions } from './software-park-scene'

type EditorOptions = Pick<RuntimeOptions, 'notify' | 'navigate'> & {
  navigation?: () => MenuContext
  previewPadding?: number | (() => number)
  hidePreviewGrid?: boolean
  published?: boolean
  contextMenu?: (event: MouseEvent) => boolean
  inspect?: (pen: StudioPen) => void
}

const generatedThemeColors = [
  { light: '#283e62', dark: '#d4deef' },
  { light: '#f6f9fe', dark: '#242d3b' },
  { light: '#dce6f4', dark: '#39485d' },
  { light: '#6080b3', dark: '#9ab6de' },
  { light: '#17324d', dark: '#e6f4ff' },
  { light: '#647d93', dark: '#7894ad' },
  { light: '#0f9f8a', dark: '#5eead4' },
  { light: '#b8d7e6', dark: '#17405a' },
] as const

function generatedThemeColor(value: unknown, theme: 'light' | 'dark') {
  if (typeof value !== 'string') return value
  const color = value.toLowerCase()
  const pair = generatedThemeColors.find(
    (item) => item.light === color || item.dark === color,
  )
  return pair?.[theme] ?? value
}

function isGeneratedThemePage(data: Pick<Meta2dData, 'pens'>) {
  if (data.pens.some(pen => (pen as StudioPen).studioBackground)) return false
  return data.pens.some((pen) =>
    ['场景标题', '页面标题'].includes((pen as StudioPen).label ?? ''),
  )
}

function generatedPageBackground(data: Pick<Meta2dData, 'background' | 'pens'>, theme: 'light' | 'dark') {
  if (
    data.pens.some((pen) => (pen as StudioPen).label === '场景标题') &&
    ['#07131f', '#e8f1f7'].includes((data.background ?? '').toLowerCase())
  )
    return theme === 'dark' ? '#07131f' : '#e8f1f7'
  return canvasThemes[theme].background
}

export function useEditor(
  onChange: () => void,
  actions: EditorOptions,
) {
  const appearance = useAppearanceStore()
  const materials = useMaterialsStore()
  let imageGeneration = 0
  const dataSource = useDataSourceStore()
  const gatewayScope = Symbol('editor-preview')
  const appContext = getCurrentInstance()!.appContext
  let widgetRenderer: ReturnType<typeof registerWidgetRenderer> | undefined
  let behavior: ReturnType<typeof createBehaviorRuntime> | undefined
  // 引擎实例不进入 Vue 深层响应式代理，避免画布内部对象被改写。
  const instance = shallowRef<Meta2d>()
  const selected = shallowRef<StudioPen>()
  const selectedCount = ref(0)
  const layers = shallowRef<StudioPen[]>([])
  const scale = ref(1)
  const pageCenter = shallowRef({ x: 0, y: 0 })
  const canUndo = ref(false)
  const canRedo = ref(false)
  const preview = ref(false)
  const tool = ref<'select' | 'pan'>('select')
  const canvasPan = shallowRef<ReturnType<typeof installCanvasPan>>()
  const panning = computed(() => canvasPan.value?.panning.value ?? false)
  const panReady = computed(
    () => tool.value === 'pan' || (canvasPan.value?.spaceHeld.value ?? false),
  )
  const grid = ref(true)
  const background = ref('#ffffff')
  const points = computed(() => dataSource.points)
  const settings = shallowRef(normalizeSettings())
  watch(() => JSON.stringify(actions.navigation?.()), () => widgetRenderer?.refresh())
  let observer: ResizeObserver | undefined
  let unsubscribe: (() => void) | undefined
  let previewData: Meta2dData | undefined
  let opening = false
  let removeLayerKeys: (() => void) | undefined
  let removeCanvasKeyboard: (() => void) | undefined
  let removeCanvasZoom: (() => void) | undefined
  let removeCanvasBounds: (() => void) | undefined
  let backgroundImageShade: HTMLDivElement | undefined
  const clamp = (value: number, min: number, max: number) =>
    Math.min(max, Math.max(min, value))
  function confineRect(rect: { x: number; y: number; width: number; height: number; rotate?: number }) {
    return confineCanvasRect(rect, settings.value)
  }
  function confineDraftPen(pen: StudioPen) {
    if (pen.parentId || pen.type) return
    Object.assign(
      pen,
      confineRect({
        x: pen.x ?? 0,
        y: pen.y ?? 0,
        width: pen.width ?? 1,
        height: pen.height ?? 1,
        rotate: pen.rotate || 0,
      }),
    )
  }
  function cardAtClient(editor: Meta2d, client: { x: number; y: number }) {
    const bounds = editor.canvas.externalElements.getBoundingClientRect()
    const point = { x: client.x - bounds.left, y: client.y - bounds.top }
    editor.canvas.calibrateMouse(point)
    const pens = editor.store.data.pens as StudioPen[]
    for (let index = pens.length - 1; index >= 0; index--) {
      const pen = pens[index]
      if (
        !pen.id ||
        pen.widget?.kind !== 'card' ||
        pen.visible === false ||
        pen.calculative?.visible === false ||
        pen.calculative?.inView === false ||
        !pen.calculative?.worldRect ||
        !pointInRect(point, pen.calculative.worldRect)
      )
        continue
      let current: StudioPen | undefined = pen
      let locked = false
      while (current) {
        if (current.locked !== undefined && current.locked !== LockState.None) {
          locked = true
          break
        }
        current = current.parentId
          ? (editor.store.pens[current.parentId] as StudioPen | undefined)
          : undefined
      }
      if (!locked) return pen
    }
  }
  function attachDraftToCard(
    editor: Meta2d,
    pen: StudioPen,
    client?: { x: number; y: number },
  ) {
    const parent = client ? cardAtClient(editor, client) : undefined
    const parentRect = parent?.calculative?.worldRect
    if (!parent?.id || !parentRect) return
    const zoom = editor.store.data.scale || 1
    const origin = editor.store.data.origin ?? { x: 0, y: 0 }
    const horizontal = Math.min(16 * zoom, (parentRect.width ?? 1) * 0.14)
    const top = Math.min(54 * zoom, (parentRect.height ?? 1) * 0.28)
    const bottom = Math.min(16 * zoom, (parentRect.height ?? 1) * 0.12)
    const inner = {
      x: (parentRect.x ?? 0) + horizontal,
      y: (parentRect.y ?? 0) + top,
      width: Math.max(zoom, (parentRect.width ?? zoom) - horizontal * 2),
      height: Math.max(zoom, (parentRect.height ?? zoom) - top - bottom),
    }
    const world = {
      x: origin.x + (pen.x ?? 0) * zoom,
      y: origin.y + (pen.y ?? 0) * zoom,
      width: Math.max(zoom, (pen.width ?? 1) * zoom),
      height: Math.max(zoom, (pen.height ?? 1) * zoom),
      rotate: pen.rotate || 0,
    }
    const ratio = Math.min(1, inner.width / world.width, inner.height / world.height)
    world.width *= ratio
    world.height *= ratio
    world.x = clamp(world.x, inner.x, inner.x + inner.width - world.width)
    world.y = clamp(world.y, inner.y, inner.y + inner.height - world.height)
    Object.assign(
      pen,
      relativeLayerRect(world, parent, {
        x: parentRect.x ?? 0,
        y: parentRect.y ?? 0,
        width: parentRect.width ?? 1,
        height: parentRect.height ?? 1,
        rotate: parentRect.rotate || 0,
      }),
      { parentId: parent.id },
    )
    parent.children = [...new Set([...(parent.children ?? []), pen.id!])]
    return parent
  }
  async function addDraftPen(
    editor: Meta2d,
    pen: StudioPen,
    client?: { x: number; y: number },
  ) {
    const parent = attachDraftToCard(editor, pen, client)
    if (!parent) confineDraftPen(pen)
    try {
      const added = await editor.addPen(pen, true, true, !parent)
      if (!added && parent) parent.children = parent.children?.filter((id) => id !== pen.id)
      return added
    } catch (cause) {
      if (parent) parent.children = parent.children?.filter((id) => id !== pen.id)
      throw cause
    }
  }
  function confineStoredPen(editor: Meta2d, pen: StudioPen) {
    if (pen.parentId || pen.type) return
    const scale = editor.store.data.scale || 1
    const origin = editor.store.data.origin ?? { x: 0, y: 0 }
    const next = confineRect({
      x: ((pen.x ?? origin.x) - origin.x) / scale,
      y: ((pen.y ?? origin.y) - origin.y) / scale,
      width: (pen.width ?? scale) / scale,
      height: (pen.height ?? scale) / scale,
      rotate: pen.rotate || 0,
    })
    pen.x = origin.x + next.x * scale
    pen.y = origin.y + next.y * scale
    pen.width = next.width * scale
    pen.height = next.height * scale
  }
  function confinePatch(editor: Meta2d, pen: StudioPen, patch: Partial<StudioPen>) {
    const keys = ['x', 'y', 'width', 'height'] as const
    if (!keys.some((key) => patch[key] !== undefined) && patch.rotate === undefined) return patch
    const current = layerWorldRect(editor, pen)
    const next = confineRect({
      x: patch.x ?? current.x!,
      y: patch.y ?? current.y!,
      width: patch.width ?? current.width!,
      height: patch.height ?? current.height!,
      rotate: patch.rotate ?? current.rotate ?? 0,
    })
    return {
      ...patch,
      ...Object.fromEntries(keys.map((key) => [key, next[key]])),
    }
  }

  function sync() {
    const editor = instance.value
    if (!editor) return
    if (backgroundImageShade) {
      const data = editor.store.data
      backgroundImageShade.style.left = `${data.origin.x + (data.x ?? 0)}px`
      backgroundImageShade.style.top = `${data.origin.y + (data.y ?? 0)}px`
      backgroundImageShade.style.width = `${(data.width ?? settings.value.width) * (data.scale ?? 1)}px`
      backgroundImageShade.style.height = `${(data.height ?? settings.value.height) * (data.scale ?? 1)}px`
    }
    const active = editor.store.active ?? []
    selectedCount.value = active.length
    const pen = active[0] as StudioPen | undefined
    selected.value = pen ? { ...pen, ...layerWorldRect(editor, pen) } : undefined
    layers.value = editor.store.data.pens.map((p) => ({
      id: p.id,
      label: (p as StudioPen).label,
      name: p.name,
      text: p.text,
      parentId: p.parentId,
      children: p.children ? [...p.children] : undefined,
      locked: p.locked,
      studioBackground: (p as StudioPen).studioBackground,
      image: p.image,
    }))
    scale.value = editor.store.data.scale ?? 1
    const data = editor.store.data
    // 空画布提示使用画布的逻辑中心，跟随引擎视口的平移和缩放。
    pageCenter.value = {
      x:
        (data.x ?? 0) +
        (data.origin?.x ?? 0) +
        ((data.width ?? settings.value.width) * scale.value) / 2,
      y:
        (data.y ?? 0) +
        (data.origin?.y ?? 0) +
        ((data.height ?? settings.value.height) * scale.value) / 2,
    }
    grid.value = editor.store.data.grid ?? true
    background.value = editor.store.data.background ?? '#ffffff'
    const index = editor.store.historyIndex ?? -1
    canUndo.value = index >= 0
    canRedo.value = index < (editor.store.histories?.length ?? 0) - 1
    widgetRenderer?.refresh()
  }
  function changed() {
    // add 事件触发时引擎还未写入历史记录，因此在本轮更新结束后读取。
    queueMicrotask(sync)
    if (!opening && !preview.value) onChange()
  }
  function mount(element: HTMLElement) {
    const editor = new Meta2d(element, {
      keydown: 1,
      grid: true,
      gridSize: 20,
      gridColor: '#edf0f5',
      activeColor: '#3564e4',
      hoverColor: '#7195ed',
      anchorRadius: 4,
      color: '#7890af',
      textColor: '#334155',
      fontFamily: 'Microsoft YaHei, sans-serif',
      minScale: CANVAS_ZOOM_MIN,
      maxScale: CANVAS_ZOOM_MAX,
      scaleOff: CANVAS_ZOOM_STEP,
      strictScope: true,
      autoAnchor: false,
      autoAlignGrid: true,
      disableAnchor: true,
      disableEmptyLine: true,
      domShapes: ['studioWidget'],
    })
    removeCanvasZoom = installCanvasZoom(editor)
    removeCanvasBounds = installCanvasBounds(editor, () => !preview.value && !opening, () => settings.value)
    registerSymbols(editor)
    widgetRenderer = registerWidgetRenderer(
      editor,
      appContext,
      () => settings.value.theme === 'dark',
      () => preview.value,
      (id, trigger, value) => behavior?.dispatch(id, trigger, value),
      actions.navigation,
      (id) => { if (preview.value) actions.navigate(id) },
    )
    behavior = createBehaviorRuntime(editor, {
      ...actions,
      active: () => preview.value,
      processAnimations: widgetRenderer.processAnimations,
      refresh: (ids) => widgetRenderer?.refresh(ids),
    })
    instance.value = editor
    backgroundImageShade = document.createElement('div')
    backgroundImageShade.className = 'canvas-background-shade'
    backgroundImageShade.dataset.testid = 'canvas-background-shade'
    backgroundImageShade.setAttribute('aria-hidden', 'true')
    editor.canvas.parentElement.appendChild(backgroundImageShade)
    canvasPan.value = installCanvasPan(editor, element, {
      canPan: () => !preview.value || settings.value.previewPan,
      tool: () => tool.value,
      onChange: () => {
        if (!preview.value) onChange()
      },
      onContextMenu: actions.contextMenu,
    })
    const groupKeydown = (event: KeyboardEvent) => {
      if (
        event.target !== editor.canvas.externalElements ||
        event.key.toLowerCase() !== 'g' ||
        !(event.ctrlKey || event.metaKey) ||
        event.altKey
      )
        return
      event.preventDefault()
      event.stopImmediatePropagation()
      if (event.shiftKey) {
        const id = editor.store.active?.[0]?.id
        if (id) layerAction((current) => ungroupLayer(current, id))
      } else if (editor.store.active?.length) layerAction(createLayerGroup)
    }
    editor.canvas.externalElements.addEventListener('keydown', groupKeydown, true)
    removeLayerKeys = () =>
      editor.canvas.externalElements.removeEventListener('keydown', groupKeydown, true)
    removeCanvasKeyboard = installCanvasKeyboard(editor, element, () => !preview.value && !opening && !panReady.value && !panning.value)
    editor.beforeRemovePens = async (pens) => {
      if (!pens.some((pen) => pen.parentId || pen.children?.length || pen.name === 'combine'))
        return true
      deleteLayerSelection(editor, pens as StudioPen[])
      return false
    }
    editor.on('undo', (action) => restoreLayerHistory(editor, action, true))
    editor.on('redo', (action) => restoreLayerHistory(editor, action, false))
    editor.on('dblclick', (event?: { pen?: Pen }) => {
      const pen = event?.pen as StudioPen | undefined
      if (preview.value || !pen?.id) return
      editor.hideInput()
      editor.active([pen])
      sync()
      actions.inspect?.(pen)
    })
    editor.on('active', sync).on('inactive', () => queueMicrotask(sync))
    for (const event of [
      'add',
      'delete',
      'update',
      'valueUpdate',
      'translatePens',
      'resizePens',
      'rotatePens',
      'undo',
      'redo',
      'combine',
      'uncombine',
      'layer',
    ])
      editor.on(event, changed)
    for (const event of ['scale', 'translate']) editor.on(event, sync)
    editor.on('add', () => {
      tool.value = 'select'
    })
    observer = new ResizeObserver(() => {
      if (!element.clientWidth || !element.clientHeight) return
      editor.resize()
      if (preview.value) fitPreview()
      else sync()
    })
    observer.observe(element)
  }
  function open(data: Meta2dData, fit = false, configuration?: PageSettings) {
    const editor = instance.value
    if (!editor) return
    opening = true
    const imageEpoch = ++imageGeneration
    canvasPan.value?.reset()
    editor.finishDrawLine()
    tool.value = 'select'
    const normalized = normalizeSettings(configuration, data)
    // 发布画面使用已保存的主题，不受浏览器内编辑器深浅色偏好影响。
    settings.value =
      !actions.published && (data.bkImage || isGeneratedThemePage(data))
        ? { ...normalized, theme: appearance.mode, followAppearance: true }
        : normalized
    editor.open(
      JSON.parse(
        JSON.stringify({
          ...data,
          width: settings.value.width,
          height: settings.value.height,
          locked: 0,
        }),
      ),
    )
    applySettings({}, false)
    if (fit || !data.width || (!data.pens.length && !data.x && !data.y))
      editor.fitSizeView(true, 45, false)
    dataSource.registerBindings(
      (editor.store.data.pens as StudioPen[]).flatMap((p) => (p.binding ? [p.binding] : [])),
    )
    sync()
    opening = false
    void refreshMaterialImages(editor, imageEpoch)
  }
  async function refreshMaterialImages(editor: Meta2d, epoch: number) {
    const targets = (editor.store.data.pens as StudioPen[])
      .filter((pen) => pen.studioResource?.ossId)
      .map((pen) => ({ id: pen.id!, ossId: pen.studioResource!.ossId!, image: pen.image }))
    if (!targets.length) return
    try {
      const urls = await materials.resolveUrls(targets.map((pen) => pen.ossId))
      if (epoch !== imageGeneration || instance.value !== editor) return
      let updated = false
      for (const target of targets) {
        const pen = editor.store.pens[target.id] as StudioPen | undefined
        const url = urls.get(target.ossId)
        if (
          !url ||
          !pen ||
          pen.studioResource?.ossId !== target.ossId ||
          pen.image !== target.image ||
          url === pen.image
        )
          continue
        editor.setValue(
          { id: target.id, image: url },
          { render: false, doEvent: false, history: false },
        )
        const original = previewData?.pens.find((pen) => pen.id === target.id)
        if (original) original.image = url
        updated = true
      }
      if (updated) {
        editor.render()
        sync()
        if (!preview.value) onChange()
      }
    } catch {
      // Keep saved URLs usable during a temporary backend failure.
    }
  }
  function snapshot(): Meta2dData {
    return previewData ?? instance.value!.data()
  }
  async function addSymbol(key: string, client?: { x: number; y: number }) {
    const editor = instance.value
    if (!editor || preview.value) return
    setTool('select')
    const bounds = editor.canvas.externalElements.getBoundingClientRect()
    const localX = client ? client.x - bounds.left : bounds.width / 2
    const localY = client ? client.y - bounds.top : bounds.height / 2
    const { x = 0, y = 0, origin = { x: 0, y: 0 }, scale: zoom = 1 } = editor.store.data
    const pen = createSymbol(key, (localX - x - origin.x) / zoom, (localY - y - origin.y) / zoom)
    pen.x! -= pen.width! / 2
    pen.y! -= pen.height! / 2
    await addDraftPen(editor, pen as StudioPen, client)
    sync()
    editor.canvas.externalElements.focus()
  }
  async function applyParkEffects() {
    const editor = instance.value
    if (!editor || preview.value) return
    const data = editor.data(), pens = data.pens as StudioPen[]
    const background = pens.find(pen => pen.id === selected.value?.id && isSoftwareParkBackground(pen)) ?? pens.find(isSoftwareParkBackground)
    if (!background) { actions.notify('当前页没有软件园底图', true); return }
    const live = editor.store.pens[background.id!] as StudioPen
    const additions = softwareParkEffectAdditions(pens, { ...background, ...layerWorldRect(editor, live) })
    if (!additions.length) { actions.notify('水景与灯光已添加，进入预览即可操作'); return }
    const before = deepClone(editor.store.data.pens, true)
    const added = await editor.addPens(additions, false, true)
    const overlays = added.filter(pen => (pen as StudioPen).studioLight || (pen as StudioPen).studioAnimation?.kind === 'water' || (pen as StudioPen).label === '园区窗灯熄灭底色')
    const overlayIds = new Set(overlays.map(pen => pen.id))
    const ordered = editor.store.data.pens.filter(pen => !overlayIds.has(pen.id))
    ordered.splice(ordered.findIndex(pen => pen.id === background.id) + 1, 0, ...overlays)
    editor.store.data.pens = ordered
    // Record the complete paint order. Native batch-add redo reverses alternating
    // layers, which can place opaque cards above their own controls.
    const action = { type: EditType.Replace, initPens: before, pens: deepClone(ordered, true), studioLayers: true }
    editor.pushHistory(action)
    editor.render()
    sync()
    onChange()
    actions.notify('已给当前底图添加水景流动和灯光开关，进入预览即可操作')
  }
  function select(id?: string) {
    if (preview.value || !id) return
    const editor = instance.value
    if (!editor) return
    const pen = (editor.store.pens[id] ?? editor.findOne(id)) as StudioPen | undefined
    if (!pen) return
    setTool('select')
    editor.active([pen])
    editor.render()
    editor.canvas.externalElements.focus({ preventScroll: true })
    sync()
  }
  function update(patch: Partial<StudioPen>) {
    if (!selected.value?.id || preview.value) return
    const editor = instance.value
    const pen = editor?.store.pens[selected.value.id] as StudioPen | undefined
    if (editor && pen && patch.widget?.kind === 'menu' &&
      patch.widget.menu?.layout === 'vertical' && pen.widget?.menu?.layout !== 'vertical') {
      const parent = pen.parentId ? editor.store.pens[pen.parentId] as StudioPen | undefined : undefined
      const bounds = parent ? layerWorldRect(editor, parent) : { y: 0, height: settings.value.height }
      // Use design coordinates so the sidebar touches both edges at any editor zoom.
      patch = { ...patch, y: bounds.y, height: bounds.height }
    }
    if (editor && pen)
      editor.setValue(
        { id: pen.id, ...layerPositionPatch(editor, pen, confinePatch(editor, pen, patch)) },
        { history: true, doEvent: false },
      )
    changed()
  }
  function remove() {
    if (preview.value) return
    instance.value?.delete()
    sync()
  }
  function undo() {
    if (!preview.value) {
      instance.value?.undo()
      sync()
    }
  }
  function redo() {
    if (!preview.value) {
      const id = selected.value?.id
      instance.value?.redo()
      if (id) select(id)
      sync()
    }
  }
  async function duplicate() {
    const editor = instance.value
    if (preview.value || !selected.value || !editor) return
    if (
      editor.store.active?.some(
        (pen) => pen.parentId || pen.children?.length || pen.name === 'combine',
      )
    ) {
      duplicateLayerSelection(editor)
      sync()
      return
    }
    const ids = new Set((editor.store.active ?? []).map((p) => p.id))
    const copies = editor.data().pens.filter((p) => ids.has(p.id)) as StudioPen[]
    const mapping = new Map(copies.map((p) => [p.id!, uid()]))
    for (const pen of copies) {
      pen.id = mapping.get(pen.id!)
      pen.studioEvents = pen.studioEvents?.map((rule) => ({
        ...rule,
        id: uid(),
        targetId: mapping.get(rule.targetId) ?? rule.targetId,
      }))
      pen.x = (pen.x ?? 0) + 20 * (editor.store.data.scale ?? 1)
      pen.y = (pen.y ?? 0) + 20 * (editor.store.data.scale ?? 1)
      confineStoredPen(editor, pen)
      pen.connectedLines = pen.connectedLines
        ?.filter((line) => mapping.has(line.lineId))
        .map((line) => ({ ...line, lineId: mapping.get(line.lineId)! }))
      for (const anchor of pen.anchors ?? []) {
        anchor.penId = pen.id
        if (anchor.connectTo) {
          anchor.connectTo = mapping.get(anchor.connectTo)
          if (!anchor.connectTo) anchor.anchorId = undefined
        }
      }
    }
    const added = await editor.addPens(copies, true)
    editor.active(added)
    sync()
  }
  function moveSelectedLayer(edge: 'front' | 'back') {
    const editor = instance.value
    const id = selected.value?.id
    if (preview.value || !editor || !id) return
    const pens = editor.store.data.pens as StudioPen[]
    const candidates = pens.filter((pen) => pen.id !== id)
    const target = edge === 'front' ? candidates[candidates.length - 1] : candidates[0]
    if (!target?.id) return
    layerAction((current) =>
      reorderLayer(current, {
        sourceId: id,
        targetId: target.id,
        placement: edge === 'front' ? 'before' : 'after',
      }),
    )
  }
  function toggleLock(id?: string) {
    const editor = instance.value
    if (preview.value || !editor) return
    const pen = (id ? editor.store.pens[id] : editor.store.active?.[0]) as StudioPen | undefined
    if (!pen?.id) return
    const locked = pen.locked !== undefined && pen.locked !== LockState.None
    editor.setValue(
      { id: pen.id, locked: locked ? LockState.None : LockState.DisableMove },
      { history: true, doEvent: false },
    )
    if (locked) editor.active([editor.store.pens[pen.id]])
    changed()
  }
  function layerAction(action: (editor: Meta2d) => unknown) {
    if (preview.value || !instance.value) return
    try {
      action(instance.value)
      sync()
    } catch (cause) {
      actions.notify(cause instanceof Error ? cause.message : '图层操作失败', true)
    }
  }
  function setTool(value: 'select' | 'pan') {
    if (preview.value && !settings.value.previewPan) return
    canvasPan.value?.reset()
    instance.value?.finishDrawLine()
    tool.value = value
    instance.value?.canvas.externalElements.focus({ preventScroll: true })
  }
  function setGrid(value: boolean) {
    instance.value?.setGrid({ grid: value })
    instance.value?.render()
    grid.value = value
    changed()
  }
  function setBackground(value: string) {
    settings.value = { ...settings.value, followAppearance: false }
    instance.value?.setBackgroundColor(value)
    instance.value?.render()
    changed()
  }
  function applyBackgroundImageAppearance(editor: Meta2d) {
    editor.canvas.canvasTemplate.canvas.style.filter = ''
    if (backgroundImageShade)
      backgroundImageShade.style.opacity =
        !actions.published && editor.store.data.bkImage && appearance.isDark ? '0.58' : '0'
  }
  function applyGeneratedPageTheme(editor: Meta2d, theme: 'light' | 'dark') {
    if (!isGeneratedThemePage(editor.store.data)) return false
    for (const pen of editor.store.data.pens as StudioPen[]) {
      const patch: Partial<StudioPen> = {}
      for (const key of ['color', 'background', 'textColor'] as const) {
        const next = generatedThemeColor(pen[key], theme)
        if (next !== pen[key]) patch[key] = next as string
      }
      if (pen.widget && pen.widget.theme !== 'canvas')
        patch.widget = { ...pen.widget, theme: 'canvas' }
      if (pen.id && Object.keys(patch).length)
        editor.setValue(
          { id: pen.id, ...patch },
          { history: false, doEvent: false, render: false },
        )
    }
    if (previewData && isGeneratedThemePage(previewData))
      for (const pen of previewData.pens as StudioPen[]) {
        for (const key of ['color', 'background', 'textColor'] as const)
          pen[key] = generatedThemeColor(pen[key], theme) as string
        if (pen.widget && pen.widget.theme !== 'canvas')
          pen.widget = { ...pen.widget, theme: 'canvas' }
      }
    return true
  }
  // 普通画布保留自身主题；预置场景和模板在打开、切页及顶部模式切换时统一跟随界面。
  function applyAppearance(resetGrid = false, forceCanvasTheme = false) {
    const editor = instance.value
    if (!editor) return
    const fixedBackgroundScene = editor.store.data.pens.some(pen => (pen as StudioPen).studioBackground)
    if (!actions.published && !fixedBackgroundScene && (settings.value.followAppearance || forceCanvasTheme)) {
      const themeChanged = settings.value.theme !== appearance.mode
      const palette = canvasThemes[appearance.mode]
      settings.value = {
        ...settings.value,
        theme: appearance.mode,
        followAppearance: true,
      }
      const generatedPage = applyGeneratedPageTheme(editor, appearance.mode)
      const canvasGrid =
        !generatedPage && (themeChanged || resetGrid)
          ? !appearance.isDark
          : editor.store.data.grid ?? !appearance.isDark
      const canvasBackground = generatedPage
        ? generatedPageBackground(editor.store.data, appearance.mode)
        : palette.background
      editor.setBackgroundColor(canvasBackground)
      editor.setGrid({ grid: canvasGrid, gridColor: palette.gridColor })
      editor.setRule({ ruleColor: palette.ruleColor })
      // 预览切换模式后，退出时恢复的设计快照也使用相同背景。
      if (previewData)
        Object.assign(previewData, {
          background: generatedPage
            ? generatedPageBackground(previewData, appearance.mode)
            : palette.background,
          grid: canvasGrid,
          gridColor: palette.gridColor,
          ruleColor: palette.ruleColor,
        })
    }
    editor.setOptions({
      ruleOptions: {
        background: appearance.isDark ? '#121b22' : '#e9edf4',
        textColor: appearance.isDark ? '#8996aa' : '#91a0b7',
      },
    })
    if (preview.value && actions.hidePreviewGrid) editor.setGrid({ grid: false })
    applyBackgroundImageAppearance(editor)
    // 发布页的留白跟随画布背景，避免编辑器深色工作区在四周形成黑边。
    editor.canvas.parentElement.style.background = actions.published
      ? editor.store.data.background || canvasThemes[settings.value.theme].background
      : canvasThemes[appearance.mode].workspace
    editor.render()
    sync()
  }
  watch(
    () => appearance.mode,
    () => {
      if (actions.published) return
      applyAppearance(false, true)
      changed()
    },
  )

  function applySettings(patch: Partial<PageSettings>, notify = true) {
    const editor = instance.value
    if (!editor || preview.value) return
    const previous = settings.value
    settings.value = normalizeSettings({
      ...previous,
      ...patch,
      ...(patch.theme !== undefined && patch.followAppearance === undefined
        ? { followAppearance: false }
        : {}),
    })
    const current = settings.value
    editor.store.data.width = current.width
    editor.store.data.height = current.height
    const theme = canvasThemes[current.theme]
    editor.setOptions({
      width: current.width,
      height: current.height,
      autoAlignGrid: current.snapToGrid,
      disableTranslate: false,
      disableScale: false,
      strictScope: true,
    })
    editor.setRule({ rule: current.ruler, ruleColor: theme.ruleColor })
    editor.setGrid({ gridSize: current.gridSize, gridScope: 'inner' })
    if (patch.theme && !current.followAppearance) {
      editor.setBackgroundColor(theme.background)
      editor.setGrid({ gridColor: theme.gridColor })
    }
    if (patch.width || patch.height) editor.fitSizeView(true, 45, false)
    applyAppearance(patch.followAppearance === true && !previous.followAppearance)
    if (notify) changed()
  }
  async function setBackgroundImage(dataUrl: string) {
    const editor = instance.value
    if (!editor || preview.value) return
    await editor.setBackgroundImage(dataUrl)
    if (dataUrl)
      settings.value = { ...settings.value, theme: appearance.mode, followAppearance: true }
    applyAppearance()
    changed()
  }
  async function addImage(asset: ImageAsset | MaterialImage, client?: { x: number; y: number }) {
    const editor = instance.value
    if (!editor || preview.value) return
    const bounds = editor.canvas.externalElements.getBoundingClientRect()
    const { x = 0, y = 0, origin, scale: zoom = 1 } = editor.store.data
    const ratio = Math.min(1, 320 / asset.width, 240 / asset.height)
    const width = asset.width * ratio,
      height = asset.height * ratio
    const pen: StudioPen = {
      id: uid(),
      name: 'rectangle',
      label: asset.name,
      image: asset.dataUrl,
      ...('resource' in asset ? { studioResource: asset.resource, crossOrigin: 'undefined' } : {}),
      imageRatio: true,
      lineWidth: 0,
      width,
      height,
      x: ((client ? client.x - bounds.left : bounds.width / 2) - x - origin.x) / zoom - width / 2,
      y: ((client ? client.y - bounds.top : bounds.height / 2) - y - origin.y) / zoom - height / 2,
    }
    await addDraftPen(editor, pen, client)
    sync()
  }
  function fitPreview() {
    const editor = instance.value
    if (!editor) return
    editor.setOptions({ disableTranslate: false, disableScale: false })
    // Fit the whole design with one scale. Never resize individual pens: images
    // and 3D views preserve their aspect internally, which otherwise breaks joins.
    const mode = actions.published && settings.value.publishedFit === 'contain'
      ? 'contain' : settings.value.previewFit
    if (mode === 'original') {
      editor.scale(1)
      editor.centerSizeView()
    } else
      editor.fitSizeView(
        mode === 'contain' ? true : mode,
        typeof actions.previewPadding === 'function' ? actions.previewPadding() : actions.previewPadding ?? 24,
        false,
      )
    editor.setOptions({
      disableTranslate: !settings.value.previewPan,
      disableScale: !settings.value.previewZoom,
    })
    sync()
  }
  function zoom(value: number) {
    if (preview.value && !settings.value.previewZoom) return
    const editor = instance.value
    if (!editor) return
    const bounds = editor.canvas.externalElements.getBoundingClientRect()
    editor.scale(value, { x: bounds.width / 2, y: bounds.height / 2 })
    sync()
  }
  function fit() {
    if (preview.value) {
      if (settings.value.previewZoom) fitPreview()
      return
    }
    instance.value?.fitSizeView(true, 45, false)
    sync()
  }
  function togglePreview() {
    const editor = instance.value
    if (!editor) return
    canvasPan.value?.reset()
    tool.value = 'select'
    if (preview.value) {
      behavior?.end()
      unsubscribe?.()
      unsubscribe = undefined
      dataSource.releaseGatewayScope(gatewayScope)
      // 重开设计快照以恢复完整视口，同时保留该画布的编辑历史。
      const histories = editor.store.histories?.slice()
      const historyIndex = editor.store.historyIndex
      opening = true
      editor.setOptions({ disableTranslate: false, disableScale: false })
      editor.open(previewData)
      editor.store.histories = histories
      editor.store.historyIndex = historyIndex
      opening = false
      previewData = undefined
      editor.lock(LockState.None)
      editor.render()
      preview.value = false
      sync()
      return
    }
    setTool('select')
    previewData = editor.data()
    preview.value = true
    editor.inactive()
    editor.lock(LockState.DisableEdit)
    editor.setRule({ rule: false })
    if (actions.hidePreviewGrid) editor.setGrid({ grid: false })
    fitPreview()
    behavior?.start()
    const bindings = (editor.store.data.pens as StudioPen[]).flatMap((p) =>
      p.binding ? [p.binding] : [],
    )
    dataSource.registerBindings(bindings)
    dataSource.setGatewayScope(
      gatewayScope,
      bindings.filter((b) => b.source === 'mqtt').map((b) => b.gatewayId || ''),
    )
    const applied = new Map<string, number>()
    unsubscribe = dataSource.subscribe((values) => {
      if (!preview.value) return
      const byId = new Map(values.map((point) => [point.id, point]))
      for (const pen of editor.store.data.pens as StudioPen[]) {
        const binding = pen.binding
        if (!binding || (binding.source || 'demo') !== dataSource.config.mode) continue
        const point = byId.get(binding.pointId)
        if (!point) continue
        if (binding.source === 'mqtt') {
          if (!point.updatedAt || applied.get(pen.id!) === point.updatedAt) continue
          applied.set(pen.id!, point.updatedAt)
        }
        try {
          editor.setValue(
            { id: pen.id, ...bindingPatch(pen, point.value) },
            { render: false, doEvent: false, history: false },
          )
          behavior?.dataChanged(pen.id!, point.value)
        } catch (cause) {
          dataSource.error = (cause as Error).message
        }
      }
      editor.render()
    })
    sync()
  }
  function playAnimation(id: string) {
    if (!preview.value) togglePreview()
    behavior?.play(id)
  }
  onBeforeUnmount(() => {
    imageGeneration++
    canvasPan.value?.dispose()
    removeLayerKeys?.()
    removeCanvasKeyboard?.()
    removeCanvasZoom?.()
    removeCanvasBounds?.()
    behavior?.dispose()
    observer?.disconnect()
    unsubscribe?.()
    dataSource.releaseGatewayScope(gatewayScope)
    dataSource.disconnect()
    widgetRenderer?.dispose()
    backgroundImageShade?.remove()
    backgroundImageShade = undefined
    instance.value?.destroy()
  })
  return {
    instance,
    selected,
    selectedCount,
    layers,
    scale,
    pageCenter,
    canUndo,
    canRedo,
    preview,
    points,
    tool,
    panning,
    panReady,
    grid,
    background,
    mount,
    open,
    snapshot,
    addSymbol,
    applyParkEffects,
    select,
    update,
    remove,
    undo,
    redo,
    duplicate,
    moveToFront: () => moveSelectedLayer('front'),
    moveToBack: () => moveSelectedLayer('back'),
    toggleLock,
    moveLayer: (move: LayerMove) =>
      layerAction((editor) =>
        move.placement === 'inside' || move.placement === 'root'
          ? moveLayerAction(editor, move)
          : reorderLayer(editor, move),
      ),
    createGroup: () => layerAction(createLayerGroup),
    ungroup: (id: string) => layerAction((editor) => ungroupLayer(editor, id)),
    setTool,
    settings,
    applySettings,
    addImage,
    setBackgroundImage,
    setGrid,
    setBackground,
    zoom,
    fit,
    togglePreview,
    playAnimation,
    pauseAnimations: () => behavior?.pause(),
    resumeAnimations: () => behavior?.resume(),
    stopAnimations: () => behavior?.stop(),
  }
}
