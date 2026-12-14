import {
  CanvasLayer,
  ctxFlip,
  ctxRotate,
  drawImage,
  pointInRect,
  renderPen,
  setGlobalAlpha,
  setElemPosition,
  LockState,
  type Meta2d,
  type Pen,
} from '@meta2d/core'
import { pointInLine } from '@meta2d/core/src/diagrams/line/line'
import type { StudioPen } from './types'
import { createProcessAnimations } from './process-animation'

const MOVING_SUFFIX = '-moving'

// Interleave native paint runs with live DOM widgets. One canvas per paint run
// keeps translucent shapes, images and controls in the same back-to-front stack.
export function installLayerStack(
  editor: Meta2d,
  hostFor: (id: string) => HTMLElement | undefined,
  isPreview: () => boolean,
) {
  const canvas = editor.canvas
  const processAnimations = createProcessAnimations(editor)
  const container = document.createElement('div')
  container.className = 'studio-layer-stack'
  Object.assign(container.style, {
    position: 'absolute',
    inset: '0',
    zIndex: '5',
    pointerEvents: 'none',
    isolation: 'isolate',
  })
  canvas.parentElement.appendChild(container)
  const originalRenderPens = canvas.renderPens
  const originalStyle = {
    zIndex: canvas.canvas.style.zIndex,
    pointerEvents: canvas.canvas.style.pointerEvents,
  }
  // Keep selection handles and drawing previews above the component stack.
  canvas.canvas.style.zIndex = '6'
  canvas.canvas.style.pointerEvents = 'none'
  const runs: HTMLCanvasElement[] = []
  const gifImages = new Map<string, HTMLImageElement>()
  let disposed = false

  function isGif(pen: StudioPen) {
    return !!pen.image && (
      /^data:image\/gif[;,]/i.test(pen.image) ||
      /\.gif(?:[?#]|$)/i.test(pen.image) ||
      // Some resource URLs are extensionless; the saved material name survives URL refreshes.
      /\.gif$/i.test(pen.label ?? '')
    )
  }
  function createGif(pen: Pen) {
    const image = document.createElement('img')
    image.className = 'studio-gif-image'
    image.dataset.penId = pen.id
    image.alt = ''
    image.draggable = false
    return image
  }
  function positionGif(pen: Pen, image: HTMLImageElement) {
    // Keep the same element and src between renders so playback never restarts.
    // Like the material palette, plain images also support OSS without CORS headers.
    if (image.getAttribute('src') !== pen.image) image.src = pen.image!
    setElemPosition(pen, image)
    const calc = pen.calculative!
    Object.assign(image.style, {
      pointerEvents: 'none',
      userSelect: 'none',
      objectFit: pen.imageRatio ? 'contain' : 'fill',
      opacity: String(calc.globalAlpha ?? pen.globalAlpha ?? 1),
      filter: '',
      transform: `rotate(${calc.rotate || 0}deg) scale(${calc.flipX ? -1 : 1}, ${calc.flipY ? -1 : 1})`,
    })
  }
  function locked(pen: Pen) {
    let current: Pen | undefined = pen
    while (current) {
      if (current.locked !== undefined && current.locked !== LockState.None) return true
      current = current.parentId ? editor.store.pens[current.parentId] : undefined
    }
    return false
  }
  function paint(ctx: CanvasRenderingContext2D, pen: Pen, liveImage = false) {
    pen = movingVisualPen(pen)
    if (
      !Number.isFinite(pen.x) ||
      pen.visible === false ||
      !pen.calculative?.inView ||
      pen.calculative.visible === false
    )
      return
    // Locking a bitmap only protects its position. Muting it changes the visual
    // reference beneath independent animation overlays and makes them mismatch.
    const muted = !pen.image && !isPreview() && locked(pen)
    if (muted) {
      ctx.save()
      ctx.filter = 'grayscale(1) saturate(0.2) opacity(58%)'
    }
    if (processAnimations.paint(ctx, pen as StudioPen, isPreview())) {
      if (muted) ctx.restore()
      return
    }
    if (!liveImage && pen.image && pen.calculative.img) {
      ctx.save()
      ctxFlip(ctx, pen)
      if (pen.rotateByRoot || pen.calculative.rotate) ctxRotate(ctx, pen)
      setGlobalAlpha(ctx, pen)
      if ((pen as StudioPen).studioLight) ctx.globalCompositeOperation = 'screen'
      drawImage(ctx, pen)
      ctx.restore()
    }
    renderPen(ctx, pen)
    if (muted) ctx.restore()
  }
  function sourceId(id?: string) {
    return id?.endsWith(MOVING_SUFFIX) ? id.slice(0, -MOVING_SUFFIX.length) : ''
  }
  function movingVisualPen(pen: Pen) {
    const id = sourceId(pen.id)
    const source = id ? editor.store.pens[id] : undefined
    if (!source?.image) return pen
    return {
      ...source,
      ...pen,
      name: source.name,
      image: source.image,
      calculative: {
        ...source.calculative,
        ...pen.calculative,
        image: source.calculative?.image,
        img: source.calculative?.img,
        imgNaturalHeight: source.calculative?.imgNaturalHeight,
        imgNaturalWidth: source.calculative?.imgNaturalWidth,
      },
    } as Pen
  }
  function renderStack() {
    if (disposed || !canvas.width || !canvas.height) return
    const nodes: HTMLElement[] = []
    const liveGifs = new Set<string>()
    let runIndex = 0
    let ctx: CanvasRenderingContext2D | undefined
    let changedImageLayer = false
    for (const pen of editor.store.data.pens as StudioPen[]) {
      // Images are painted inline, so the engine's separate image planes stay empty.
      if (pen.image && pen.canvasLayer !== CanvasLayer.CanvasMain) {
        pen.canvasLayer = CanvasLayer.CanvasMain
        changedImageLayer = true
      }
      if (pen.widget) {
        ctx = undefined
        const host = hostFor(pen.id!)
        if (host) {
          host.style.zIndex = String(nodes.length)
          nodes.push(host)
        }
        continue
      }
      if (!pen.calculative?.inView || pen.visible === false || pen.calculative.visible === false)
        continue
      const liveImage = !!pen.id && isGif(pen)
      if (liveImage) {
        // Canvas drawImage freezes GIFs on their first frame. Interleave a live
        // browser image with paint runs, preserving the exact component order.
        ctx = undefined
        let image = gifImages.get(pen.id!)
        if (!image) {
          image = createGif(pen)
          gifImages.set(pen.id!, image)
        }
        liveGifs.add(pen.id!)
        positionGif(pen, image)
        image.style.zIndex = String(nodes.length)
        nodes.push(image)
      }
      if (!ctx) {
        let run = runs[runIndex]
        if (!run) {
          run = document.createElement('canvas')
          run.className = 'studio-paint-run'
          Object.assign(run.style, { position: 'absolute', inset: '0', pointerEvents: 'none' })
          runs[runIndex] = run
        }
        runIndex++
        if (run.width !== canvas.canvas.width || run.height !== canvas.canvas.height) {
          run.width = canvas.canvas.width
          run.height = canvas.canvas.height
        }
        run.style.width = canvas.width + 'px'
        run.style.height = canvas.height + 'px'
        run.style.zIndex = String(nodes.length)
        ctx = run.getContext('2d')!
        ctx.setTransform(1, 0, 0, 1, 0, 0)
        ctx.clearRect(0, 0, run.width, run.height)
        const ratio = editor.store.dpiRatio || 1
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
        ctx.translate(editor.store.data.x || 0, editor.store.data.y || 0)
        ctx.strokeStyle = editor.store.styles.color
        nodes.push(run)
      }
      paint(ctx, pen, liveImage)
    }
    for (const [id, image] of gifImages) {
      if (liveGifs.has(id)) continue
      image.remove()
      gifImages.delete(id)
    }
    while (runs.length > runIndex) runs.pop()!.remove()
    // Only move a DOM node when its position changes, preserving input focus.
    nodes.forEach((node, index) => {
      if (container.children[index] !== node)
        container.insertBefore(node, container.children[index] ?? null)
    })
    if (changedImageLayer) {
      canvas.canvasImage.init()
      canvas.canvasImageBottom.init()
    }
  }
  const movingHosts = new Map<string, HTMLElement>()
  function renderMovingHost(pen: Pen, live: Set<string>) {
    if (!pen.id) return false
    const id = sourceId(pen.id)
    if (!id) return false
    const source = editor.store.pens[id] as StudioPen | undefined
    if (source && isGif(source)) {
      live.add(pen.id)
      let image = movingHosts.get(pen.id) as HTMLImageElement | undefined
      if (!image) {
        image = createGif(pen)
        image.classList.add('is-moving')
        container.appendChild(image)
        movingHosts.set(pen.id, image)
      }
      positionGif(movingVisualPen(pen), image)
      image.style.opacity = String(Number(image.style.opacity) * 0.58)
      image.style.zIndex = '9999'
      return true
    }
    if (!source?.widget) return false
    const sourceHost = hostFor(id)
    if (!sourceHost) return false
    live.add(pen.id)
    let host = movingHosts.get(pen.id)
    if (!host) {
      host = sourceHost.cloneNode(true) as HTMLElement
      host.classList.add('is-moving')
      host.dataset.penId = pen.id
      Object.assign(host.style, {
        pointerEvents: 'none',
        opacity: '0.58',
        zIndex: '9999',
      })
      container.appendChild(host)
      movingHosts.set(pen.id, host)
    }
    host.style.display = 'block'
    setElemPosition(pen, host)
    return true
  }
  function pruneMovingHosts(live: Set<string>) {
    for (const [id, host] of movingHosts) {
      if (live.has(id)) continue
      host.remove()
      movingHosts.delete(id)
    }
  }
  canvas.renderPens = () => {
    renderStack()
    const ctx = canvas.offscreen.getContext('2d')!
    if (canvas.drawingLine) paint(ctx, canvas.drawingLine)
    if (canvas.pencilLine) paint(ctx, canvas.pencilLine)
    const liveMovingHosts = new Set<string>()
    const moving = (pen: Pen) => {
      if (!renderMovingHost(pen, liveMovingHosts)) paint(ctx, pen)
      for (const id of pen.children ?? []) {
        const child = editor.store.pens[id]
        if (child) moving(child)
      }
    }
    for (const pen of canvas.movingPens ?? []) moving(pen)
    pruneMovingHosts(liveMovingHosts)
  }
  // Native paint canvases are pointer-transparent. Prevent a covered control
  // from receiving a click; let the editor handle the visible foreground pen.
  function covered(event: Event) {
    if (!isPreview() || !(event instanceof MouseEvent) || !(event.target instanceof Element)) return
    const host = event.target.closest<HTMLElement>('.studio-widget-host')
    if (!host) return
    const pens = editor.store.data.pens as StudioPen[]
    const index = pens.findIndex((pen) => pen.id === host.dataset.penId)
    if (index < 0) return
    const bounds = canvas.externalElements.getBoundingClientRect()
    const point = {
      x: event.clientX - bounds.left - (editor.store.data.x || 0),
      y: event.clientY - bounds.top - (editor.store.data.y || 0),
    }
    const occluded = pens
      .slice(index + 1)
      .some(
        (pen) =>
          !pen.widget &&
          pen.name !== 'combine' &&
          pen.visible !== false &&
          pen.calculative?.visible !== false &&
          pen.calculative?.inView &&
          (pen.type ? pointInLine(point, pen) : pointInRect(point, pen.calculative.worldRect!)),
      )
    if (!occluded) return
    event.stopImmediatePropagation()
    if (event instanceof PointerEvent) return
    event.preventDefault()
    const init = {
      bubbles: true,
      cancelable: true,
      clientX: event.clientX,
      clientY: event.clientY,
      button: event.button,
      buttons: event.buttons,
      ctrlKey: event.ctrlKey,
      shiftKey: event.shiftKey,
      altKey: event.altKey,
      metaKey: event.metaKey,
    }
    canvas.externalElements.dispatchEvent(
      event instanceof WheelEvent
        ? new WheelEvent(event.type, {
            ...init,
            deltaX: event.deltaX,
            deltaY: event.deltaY,
            deltaMode: event.deltaMode,
          })
        : new MouseEvent(event.type, init),
    )
  }
  const events = [
    'pointerdown',
    'pointerup',
    'mousedown',
    'mouseup',
    'mousemove',
    'click',
    'dblclick',
    'wheel',
  ]
  for (const event of events)
    container.addEventListener(event, covered, { capture: true, passive: false })
  return {
    container,
    processAnimations,
    refresh: renderStack,
    dispose() {
      disposed = true
      processAnimations.dispose()
      canvas.renderPens = originalRenderPens
      Object.assign(canvas.canvas.style, originalStyle)
      for (const event of events) container.removeEventListener(event, covered, true)
      pruneMovingHosts(new Set())
      container.remove()
      gifImages.clear()
      runs.length = 0
    },
  }
}
