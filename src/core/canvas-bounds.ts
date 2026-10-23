import { calcCenter, calcRightBottom, getRect, type Meta2d, type Pen } from '@meta2d/core'
import { relativeLayerRect } from './layer-actions'

interface Size { width: number; height: number }
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
const geometryKeys = ['x', 'y', 'width', 'height', 'rotate'] as const

export function installCanvasBounds(editor: Meta2d, enabled: () => boolean, size: () => Size) {
  const canvas = editor.canvas
  let correcting = false
  function confine(pens: Pen[], activeTransform: boolean) {
    if (correcting || !enabled() || !pens.length) return
    const ids = new Set(pens.map(p => p.id))
    const roots = pens.filter(p => {
      let parent = p.parentId, seen = new Set<string>()
      while (parent && !seen.has(parent)) {
        if (ids.has(parent)) return false
        seen.add(parent); parent = editor.store.pens[parent]?.parentId
      }
      return !!p.calculative?.worldRect && !p.isRuleLine
    })
    if (!roots.length) return
    const all = canvas.getAllByPens(roots).filter(p => p.calculative?.worldRect && !p.isRuleLine)
    const bounds = getRect(all), page = size(), { origin, scale = 1 } = editor.store.data
    const width = page.width * scale, height = page.height * scale
    if (![bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isFinite)) return
    const factor = Math.min(1, width / Math.max(bounds.width!, 1e-9), height / Math.max(bounds.height!, 1e-9))
    const x = clamp(bounds.x!, origin.x, origin.x + Math.max(0, width - bounds.width! * factor))
    const y = clamp(bounds.y!, origin.y, origin.y + Math.max(0, height - bounds.height! * factor))
    if (Math.abs(x - bounds.x!) < 1e-7 && Math.abs(y - bounds.y!) < 1e-7 && Math.abs(factor - 1) < 1e-9) return
    correcting = true
    try {
      // Transform each selected root once; descendants keep their relative
      // layout. Nested selections use parent-relative storage coordinates.
      const next = roots.map(p => {
        const r = p.calculative!.worldRect!
        return { pen: p, rect: { x: x + (r.x! - bounds.x!) * factor, y: y + (r.y! - bounds.y!) * factor,
          width: r.width! * factor, height: r.height! * factor, rotate: r.rotate || 0 } }
      })
      for (const { pen, rect } of next) {
        const parent = pen.parentId ? editor.store.pens[pen.parentId] : undefined
        if (parent) {
          const p = parent.calculative!.worldRect!
          const relative = relativeLayerRect(rect, parent, { x: p.x!, y: p.y!, width: p.width!, height: p.height!, rotate: p.rotate || 0 })
          editor.setPenRect(pen, relative, false)
        } else editor.setPenRect(pen, { x: (rect.x - origin.x) / scale, y: (rect.y - origin.y) / scale,
          width: rect.width / scale, height: rect.height / scale }, false)
      }
      for (const pen of all) if (!pen.type) canvas.updateLines(pen, true)
      // Preserve the native rotated selection frame during a drag so its next
      // delta, handles and the final history entry use the corrected geometry.
      if (activeTransform && canvas.activeRect) {
        const r = canvas.activeRect
        r.x = x + (r.x! - bounds.x!) * factor; r.y = y + (r.y! - bounds.y!) * factor
        r.width! *= factor; r.height! *= factor
        calcRightBottom(r); calcCenter(r); canvas.getSizeCPs()
      }
      editor.initImageCanvas(all); editor.initTemplateCanvas(all); editor.render()
    } finally { correcting = false }
  }
  const transform = (pens: Pen[] = []) => confine(pens, true)
  // Native resize/rotation emits before it records history. Correct in that
  // same turn so undo and redo never restore an out-of-bounds result.
  editor.on('resizePens', transform).on('rotatePens', transform)
  const update = canvas.updateValue
  canvas.updateValue = (pen, data) => {
    update.call(canvas, pen, data)
    if (geometryKeys.some(key => data[key] !== undefined)) confine([pen], false)
  }
  return () => {
    editor.off('resizePens', transform).off('rotatePens', transform)
    canvas.updateValue = update
  }
}
