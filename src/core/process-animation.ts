import { ctxFlip, ctxRotate, setGlobalAlpha, type Meta2d, type Pen, type Point } from '@meta2d/core'
import type { StudioPen } from './types'

export function isProcessAnimation(pen: StudioPen) {
  return pen.studioAnimation?.kind === 'fan'
    ? !!pen.image && !pen.type
    : !!pen.type && (pen.studioAnimation?.kind === 'fluid' || (pen.studioAnimation?.kind === 'water' && !!pen.close))
}

interface Motion {
  pen: StudioPen
  progress: number
  velocity: number
  paused: boolean
}
interface FluidPaint {
  signature: string
  path: Path2D
  buffer: HTMLCanvasElement
}

// Runtime clocks and paint buffers stay outside project data and undo history.
export function createProcessAnimations(editor: Meta2d) {
  const motions = new Map<string, Motion>()
  const fluidPaint = new WeakMap<Pen, FluidPaint>()
  let frame = 0, previous = 0, disposed = false
  function animate(now: number) {
    frame = 0
    if (disposed || document.hidden) { previous = 0; return }
    const dt = previous ? Math.min(100, now - previous) : 0
    previous = now
    for (const [id, motion] of motions) {
      if (editor.store.pens[id] !== motion.pen || !isProcessAnimation(motion.pen)) {
        motions.delete(id)
        continue
      }
      if (motion.paused) continue
      const config = motion.pen.studioAnimation!
      const ramp = config.kind === 'fan' ? config.startup ?? 1600 : 0
      motion.velocity = ramp ? Math.min(1, motion.velocity + dt / ramp) : 1
      motion.progress += dt / config.duration * motion.velocity
      if (config.cycles > 0 && motion.progress >= config.cycles) motions.delete(id)
    }
    editor.render()
    schedule()
  }
  function schedule() {
    if (!frame && !disposed && !document.hidden && [...motions.values()].some(motion => !motion.paused))
      frame = requestAnimationFrame(animate)
    else if (!motions.size || [...motions.values()].every(motion => motion.paused)) previous = 0
  }
  function visibility() {
    cancelAnimationFrame(frame); frame = 0; previous = 0
    if (!document.hidden) schedule()
  }
  document.addEventListener('visibilitychange', visibility)
  function linePath(pen: StudioPen) {
    const anchors = pen.calculative?.worldAnchors ?? []
    if (anchors.length < 2 || anchors.some(point => !Number.isFinite(point.x) || !Number.isFinite(point.y))) return
    const signature = JSON.stringify(anchors.map(point => [point.x, point.y, point.prev?.x, point.prev?.y, point.next?.x, point.next?.y])) + !!pen.close
    let cached = fluidPaint.get(pen)
    if (cached?.signature === signature) return cached
    const path = new Path2D()
    path.moveTo(anchors[0]!.x, anchors[0]!.y)
    function segment(from: Point, to: Point) {
      if (from.next && to.prev) path.bezierCurveTo(from.next.x, from.next.y, to.prev.x, to.prev.y, to.x, to.y)
      else if (from.next || to.prev) { const control = from.next ?? to.prev!; path.quadraticCurveTo(control.x, control.y, to.x, to.y) }
      else path.lineTo(to.x, to.y)
    }
    for (let index = 1; index < anchors.length; index++) segment(anchors[index - 1]!, anchors[index]!)
    if (pen.close) segment(anchors.at(-1)!, anchors[0]!)
    cached = { signature, path, buffer: cached?.buffer ?? document.createElement('canvas') }
    fluidPaint.set(pen, cached)
    return cached
  }
  function paint(ctx: CanvasRenderingContext2D, pen: StudioPen, preview: boolean) {
    if (!isProcessAnimation(pen) || !pen.calculative?.worldRect) return false
    const rect = pen.calculative.worldRect, config = pen.studioAnimation!
    const left = rect.x ?? 0, top = rect.y ?? 0
    const motion = preview ? motions.get(pen.id!) : undefined
    const progress = (motion?.progress ?? 0) * (config.reverse ? -1 : 1)
    ctx.save()
    setGlobalAlpha(ctx, pen)
    if (config.kind === 'fan') {
      const image = pen.calculative.img
      if (image && rect.width && rect.height) {
        ctxFlip(ctx, pen)
        if (pen.rotateByRoot || pen.calculative.rotate) ctxRotate(ctx, pen)
        ctx.translate(left + rect.width / 2, top + rect.height / 2)
        ctx.scale(rect.width / 2, rect.height / 2)
        ctx.beginPath(); ctx.arc(0, 0, 1, 0, Math.PI * 2); ctx.clip()
        ctx.rotate((progress % 1) * Math.PI * 2)
        ctx.drawImage(image, -1, -1, 2, 2)
      }
    } else if (config.kind === 'water') {
      const cached = linePath(pen)
      if (cached && !preview) {
        ctx.strokeStyle = '#6aafbd'; ctx.globalAlpha *= .45
        ctx.lineWidth = editor.store.data.scale || 1; ctx.setLineDash([3,3]); ctx.stroke(cached.path)
      }
      if (cached && motion && rect.width && rect.height) {
        // Paint only within the editable shoreline. The photograph supplies all
        // rocks, banks and reflections; animation adds a restrained moving sheen.
        ctx.clip(cached.path)
        ctx.translate(left, top)
        ctx.scale(rect.width, rect.height)
        const phase = (progress % 1) * Math.PI * 2
        const alpha = ctx.globalAlpha
        ctx.strokeStyle = config.color
        ctx.lineCap = 'round'
        if (config.waterMode === 'fall') {
          ctx.lineWidth = .014
          for (let i = 0; i < 17; i++) {
            const x = (i + .5) / 17
            const y = ((progress * (1 + i % 3 * .12) + i * .371) % 1 + 1) % 1
            const gradient = ctx.createLinearGradient(x, y - .32, x, y + .25)
            gradient.addColorStop(0, 'transparent')
            gradient.addColorStop(.6, config.color)
            gradient.addColorStop(1, 'transparent')
            ctx.strokeStyle = gradient
            ctx.globalAlpha = alpha * (.22 + (i % 4) * .04)
            ctx.beginPath(); ctx.moveTo(x, y - .32); ctx.lineTo(x + .005 * Math.sin(phase + i), y + .25); ctx.stroke()
          }
        } else {
          const amplitude = Math.min(.08, config.amplitude / Math.max(1, pen.height ?? 100))
          ctx.lineWidth = .005
          for (let row = -1; row < 13; row++) {
            const y = row / 12 + .018 * Math.sin(phase + row * 1.3)
            for (let col = 0; col < 4; col++) {
              const offset = col * .29 + .05 * Math.sin(phase + row * .8)
              ctx.globalAlpha = alpha * (.18 + .11 * (.5 + .5 * Math.sin(phase + row * 1.9 + col)))
              ctx.beginPath()
              for (let step = 0; step <= 14; step++) {
                const x = offset + step * .011
                const yy = y + amplitude * Math.sin(x * 18 + phase + row * 2)
                if (step) ctx.lineTo(x, yy); else ctx.moveTo(x, yy)
              }
              ctx.stroke()
            }
          }
          // Short, flattened rings near the cascade, with a gentle fade.
          for (let i = 0; i < 3; i++) {
            const t = ((progress + i / 3) % 1 + 1) % 1
            ctx.globalAlpha = alpha * .17 * (1 - t)
            ctx.beginPath(); ctx.ellipse(.76, .23, .06 + t * .2, .018 + t * .055, 0, 0, Math.PI * 2); ctx.stroke()
          }
        }
      }
    } else {
      const cached = linePath(pen)
      if (cached) {
        const zoom = editor.store.data.scale || 1
        const lineWidth = Math.max(.25, pen.calculative.lineWidth ?? (pen.lineWidth ?? 6) * zoom)
        ctx.strokeStyle = config.color
        ctx.lineWidth = lineWidth
        ctx.lineCap = 'round'; ctx.lineJoin = 'round'
        const alpha = ctx.globalAlpha
        ctx.globalAlpha = alpha * (preview ? .05 : .32)
        ctx.stroke(cached.path)
        if (motion) {
          const pad = 8 * zoom, width = Math.max(1, (rect.width ?? 0) + pad * 2), height = Math.max(1, (rect.height ?? 0) + pad * 2)
          const density = Math.min(1, 2048 / width, 2048 / height, Math.sqrt(2_000_000 / (width * height)))
          const buffer = cached.buffer, bw = Math.ceil(width * density), bh = Math.ceil(height * density)
          if (buffer.width !== bw || buffer.height !== bh) { buffer.width = bw; buffer.height = bh }
          const off = buffer.getContext('2d')!
          off.setTransform(1, 0, 0, 1, 0, 0); off.globalCompositeOperation = 'source-over'; off.clearRect(0, 0, bw, bh)
          off.setTransform(density, 0, 0, density, (-left + pad) * density, (-top + pad) * density)
          off.strokeStyle = config.color; off.lineWidth = lineWidth * 5; off.lineCap = 'butt'; off.lineJoin = 'round'
          off.setLineDash([54, 36, 30, 72].map(value => value * zoom)); off.lineDashOffset = -(progress % 1) * 192 * zoom
          off.filter = `blur(${6 * zoom * density}px)`; off.stroke(cached.path)
          off.filter = 'none'; off.globalCompositeOperation = 'destination-in'; off.setLineDash([])
          off.lineWidth = lineWidth; off.lineCap = 'round'; off.stroke(cached.path)
          ctx.globalAlpha = alpha * .5
          ctx.drawImage(buffer, left - pad, top - pad, width, height)
        }
      }
    }
    ctx.restore()
    return true
  }
  return {
    paint,
    play(pen: StudioPen) {
      if (disposed || !pen.id || !isProcessAnimation(pen)) return
      motions.set(pen.id, { pen, progress: 0, velocity: 0, paused: false })
      schedule()
    },
    pause(id?: string) { for (const [key, motion] of motions) if (!id || key === id) motion.paused = true; visibility() },
    resume() { for (const motion of motions.values()) motion.paused = false; previous = 0; schedule() },
    stop(id?: string) {
      if (id) motions.delete(id); else motions.clear()
      if (!motions.size) { cancelAnimationFrame(frame); frame = 0; previous = 0 }
    },
    dispose() {
      disposed = true; cancelAnimationFrame(frame); motions.clear()
      document.removeEventListener('visibilitychange', visibility)
    },
  }
}
export type ProcessAnimations = ReturnType<typeof createProcessAnimations>
