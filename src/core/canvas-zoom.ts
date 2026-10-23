import type { Meta2d } from '@meta2d/core'

export const CANVAS_ZOOM_MIN = 0.1
export const CANVAS_ZOOM_MAX = 5
export const CANVAS_ZOOM_STEP = 0.1

export function installCanvasZoom(editor: Meta2d) {
  const canvas = editor.canvas
  const originalScale = canvas.scale
  // Wheel and touch gestures call canvas.scale directly. Clamp here so they and
  // toolbar/fit commands reach the same limits instead of rejecting an overshoot.
  const boundedScale: typeof canvas.scale = (value, center) => {
    if (!Number.isFinite(value)) return
    const min = editor.store.data.minScale || editor.store.options.minScale || CANVAS_ZOOM_MIN
    const max = editor.store.data.maxScale || editor.store.options.maxScale || CANVAS_ZOOM_MAX
    const next = Math.min(max, Math.max(min, Math.round(value * 1_000_000) / 1_000_000))
    if (next === editor.store.data.scale) return
    originalScale.call(canvas, next, center)
  }
  canvas.scale = boundedScale
  return () => {
    if (canvas.scale === boundedScale) canvas.scale = originalScale
  }
}
