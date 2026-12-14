import type { MenuContext } from './menu'
import { defineAsyncComponent, h, nextTick, render, type AppContext } from 'vue'
import { LockState, type Meta2d, type Pen, setElemPosition } from '@meta2d/core'
const CanvasWidget = defineAsyncComponent(() => import('../components/CanvasWidget.vue'))
import type { StudioPen } from './types'
import type { Trigger } from './behaviors'
import { installLayerStack } from './layer-stack'

export function registerWidgetRenderer(
  editor: Meta2d,
  appContext: AppContext,
  isDark: () => boolean,
  isPreview: () => boolean,
  onInteraction: (id: string, trigger: Trigger, value?: unknown) => void,
  getNavigation?: () => MenuContext,
  onNavigate?: (id: string) => void,
) {
  const hosts = new Map<
    string,
    { outer: HTMLDivElement; inner: HTMLDivElement; signature: string; preview?: boolean }
  >()
  const stack = installLayerStack(editor, (id) => hosts.get(id)?.outer, isPreview)
  const pending = new Map<string, StudioPen>()
  let frame = 0
  let disposed = false
  function locked(pen: Pen) {
    let current: Pen | undefined = pen
    while (current) {
      if (current.locked !== undefined && current.locked !== LockState.None) return true
      current = current.parentId ? editor.store.pens[current.parentId] : undefined
    }
    return false
  }
  function draw(pen: StudioPen) {
    const id = pen.id
    if (disposed || !id || id.endsWith('-moving') || !pen.widget || !pen.calculative?.worldRect)
      return
    let host = hosts.get(id)
    if (!host) {
      const outer = document.createElement('div'),
        inner = document.createElement('div')
      outer.className = 'studio-widget-host'
      outer.dataset.penId = id
      inner.className = 'studio-widget-scale'
      outer.appendChild(inner)
      stack.container.appendChild(outer)
      host = { outer, inner, signature: '' }
      hosts.set(id, host)
    }
    pen.calculative.singleton ??= {}
    pen.calculative.singleton.div = host.outer
    setElemPosition(pen, host.outer)
    const preview = isPreview()
    const interactionChanged = host.preview !== preview
    host.outer.style.pointerEvents = preview && !interactionChanged ? 'auto' : 'none'
    host.inner.inert = !preview || interactionChanged
    host.outer.style.display =
      pen.visible === false || pen.calculative.visible === false || pen.calculative.inView === false
        ? 'none'
        : 'block'
    host.outer.style.opacity = String(pen.calculative.globalAlpha ?? pen.globalAlpha ?? 1)
    const scale = editor.store.data.scale || 1
    const rect = pen.calculative.worldRect
    const width = Math.max(20, (rect.width ?? 0) / scale),
      height = Math.max(20, (rect.height ?? 0) / scale)
    host.inner.style.width = width + 'px'
    host.inner.style.height = height + 'px'
    host.inner.style.transform = 'scale(' + scale + ')'
    host.outer.classList.toggle('is-selected', !!pen.calculative.active && !isPreview())
    host.outer.classList.toggle('is-locked', !preview && locked(pen))
    const props = {
      config: pen.widget,
      ...(pen.widget.kind === 'menu' ? { navigation: getNavigation?.() } : {}),
      binding: pen.binding,
      dark: isDark(),
      preview: isPreview(),
      ...(pen.widget.kind === 'model3d' ? { renderScale: scale } : {}),
      fontSize: (pen.fontSize || 14 * scale) / scale,
      id,
    }
    const signature = JSON.stringify(props)
    if (signature !== host.signature) {
      host.signature = signature
      const vnode = h(CanvasWidget, {
        ...props,
        config: structuredClone(pen.widget),
        onInteraction: (trigger: Trigger, value?: unknown) => onInteraction(id, trigger, value),
        onNavigate: (pageId: string) => { if (isPreview()) onNavigate?.(pageId) },
      })
      vnode.appContext = appContext
      render(vnode, host.inner)
    }
    if (interactionChanged) {
      host.preview = preview
      const current = host
      // 等 Vue 完成预览默认值重置后再开放交互，避免刚输入的内容被初始化覆盖。
      void nextTick(() => {
        if (hosts.get(id) !== current || current.preview !== preview) return
        current.inner.inert = !preview
        current.outer.style.pointerEvents = preview ? 'auto' : 'none'
      })
    }
  }
  function schedule(pen?: Pen) {
    if (!pen?.id || pen.id.endsWith('-moving') || disposed) return
    pending.set(pen.id, pen as StudioPen)
    if (!frame)
      frame = requestAnimationFrame(() => {
        frame = 0
        for (const p of pending.values()) if (editor.store.pens[p.id!] === p) draw(p)
        pending.clear()
        stack.refresh()
      })
  }
  function destroy(pen?: Pen) {
    if (!pen?.id) return
    pending.delete(pen.id)
    const host = hosts.get(pen.id)
    if (host) {
      render(null, host.inner)
      host.outer.remove()
      hosts.delete(pen.id)
    }
  }
  editor.register({
    studioWidget(pen: Pen) {
      pen.disableInput = true
      pen.onMove = schedule
      pen.onResize = schedule
      pen.onRotate = schedule
      pen.onValue = schedule
      pen.onScale = schedule
      pen.onDestroy = destroy
      schedule(pen)
      return new Path2D()
    },
  })
  return {
    processAnimations: stack.processAnimations,
    refresh(ids?: string[]) {
      const pens = ids
        ? ids.map((id) => editor.findOne(id)).filter((pen): pen is Pen => !!pen)
        : editor.store.data.pens
      for (const pen of pens) if ((pen as StudioPen).widget) schedule(pen)
      for (const id of hosts.keys()) if (!editor.store.pens[id]) destroy({ id })
    },
    dispose() {
      disposed = true
      cancelAnimationFrame(frame)
      pending.clear()
      for (const id of hosts.keys()) destroy({ id })
      stack.dispose()
    },
  }
}
