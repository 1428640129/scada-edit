import type { Meta2d, Pen } from '@meta2d/core'
import type { StudioPen } from './types'
import {
  conditionMatches,
  safeLink,
  type Trigger,
  type EventRule,
  type AnimationConfig,
} from './behaviors'
import { parseWidget } from './widgets'
import { isProcessAnimation, type ProcessAnimations } from './process-animation'
import { running, scaleValue } from './point-protocol'
import type { PointValue } from './types'

function frames(config: AnimationConfig) {
  const half = config.duration / 2,
    direction = config.reverse ? -1 : 1,
    distance = config.amplitude * direction
  switch (config.kind) {
    case 'blink':
      return [
        { duration: half, globalAlpha: 0.15 },
        { duration: half, globalAlpha: 1 },
      ]
    case 'pulse':
      return [
        { duration: half, scale: 1 + config.amplitude / 100 },
        { duration: half, scale: 1 },
      ]
    case 'rotate':
      return [{ duration: config.duration, rotate: 360 * direction }]
    case 'bounce':
      return [
        { duration: half, y: -distance },
        { duration: half, y: distance },
      ]
    case 'shake':
      return [
        { duration: half / 2, x: -distance / 2 },
        { duration: half, x: distance },
        { duration: half / 2, x: -distance / 2 },
      ]
    case 'move':
      return [
        { duration: half, x: distance },
        { duration: half, x: -distance },
      ]
    case 'fade':
      return [
        { duration: 1, globalAlpha: 0 },
        { duration: config.duration - 1, globalAlpha: 1 },
      ]
    default:
      return []
  }
}
export interface RuntimeOptions {
  processAnimations?: ProcessAnimations
  active: () => boolean
  refresh: (ids?: string[]) => void
  notify: (message: string, error?: boolean) => void
  navigate: (id: string) => void
}
export function createBehaviorRuntime(editor: Meta2d, options: RuntimeOptions) {
  let frame = 0
  let enabled = false
  const animated = new Set<string>()
  const readValues = new Map<string, unknown>()
  function active() {
    return enabled && options.active()
  }
  function refresh() {
    options.refresh()
    editor.render()
  }
  function monitor() {
    if (frame || !active()) return
    frame = requestAnimationFrame(() => {
      frame = 0
      options.refresh([...animated])
      if ([...editor.store.animates].some((pen) => !pen.calculative?.pause)) monitor()
    })
  }
  function play(id: string) {
    if (!active()) return
    const pen = editor.findOne(id) as StudioPen | undefined,
      config = pen?.studioAnimation
    if (!pen || !config || config.kind === 'none') return
    editor.stopAnimate([pen])
    options.processAnimations?.stop(id)
    if (isProcessAnimation(pen)) {
      options.processAnimations?.play(pen)
      return
    }
    const common = { id, autoPlay: false, animateCycle: config.cycles, keepAnimateState: false }
    if (config.kind === 'flow') {
      if (!pen.type) return
      editor.setValue(
        {
          ...common,
          lineAnimateType: 0,
          animateColor: config.color,
          animateReverse: config.reverse,
          animateSpan: 2,
          curveAnimate: true,
          // Meta2d line duration is in seconds; node frames use milliseconds.
          duration: config.duration / 1000,
          animateTimingFunction: '0,0,1,1',
        },
        { history: false, doEvent: false, render: false },
      )
    } else {
      if (pen.type) return
      editor.setValue(
        { ...common, frames: frames(config) },
        { history: false, doEvent: false, render: false },
      )
    }
    animated.add(id)
    editor.startAnimate([pen])
    monitor()
  }
  function pause(id?: string) {
    if (!active()) return
    editor.pauseAnimate(id)
    options.processAnimations?.pause(id)
    refresh()
  }
  function resume() {
    if (!active()) return
    options.processAnimations?.resume()
    for (const pen of editor.store.animates) {
      const state = pen.calculative
      if (!state?.pause) continue
      // Core resumes frame clocks, but leaves the node and line cycle clocks unchanged.
      const elapsed = Date.now() - state.pause
      if (state.start) state.start += elapsed
      if (state.cycleStart) state.cycleStart += elapsed
      editor.startAnimate([pen])
    }
    monitor()
  }
  function stop(id?: string) {
    options.processAnimations?.stop(id)
    if (id) editor.stopAnimate(id)
    else editor.stopAnimate()
    refresh()
  }
  function setProperty(target: StudioPen, rule: EventRule, value: unknown) {
    let patch: Partial<StudioPen> = {}
    const property = rule.property
    if (property === 'value' || property === 'disabled') {
      if (!target.widget) throw new Error('目标组件不支持控件数值或禁用状态')
      let next: unknown = value
      if (property === 'disabled' || target.widget.kind === 'switch')
        next = value === true || value === 'true' || value === 1 || value === '1'
      else if (
        property === 'value' &&
        ['number', 'slider', 'progress', 'statistic', 'date', 'datetime', 'time'].includes(target.widget.kind)
      ) {
        next = Number(value)
        if (!Number.isFinite(next)) throw new Error('目标数值必须是数字')
      }
      patch.widget = parseWidget({ ...target.widget, [property]: next })
    } else if (property === 'text' && target.widget) {
      patch.widget = { ...target.widget, title: String(value ?? '') }
    } else if (property === 'color' && target.widget) {
      if (!/^#[0-9a-f]{6}$/i.test(String(value))) throw new Error('颜色请使用 #rrggbb 格式')
      patch.widget = { ...target.widget, color: String(value) }
    } else if (property === 'visible')
      patch.visible = value === true || value === 'true' || value === 1 || value === '1'
    else if (property === 'rotate') {
      const rotate = Number(value)
      if (!Number.isFinite(rotate)) throw new Error('角度必须是数字')
      patch.rotate = rotate
    } else {
      if (
        ['color', 'background', 'textColor'].includes(property) &&
        !/^#[0-9a-f]{6}$/i.test(String(value))
      )
        throw new Error('颜色请使用 #rrggbb 格式')
      patch = { [property]: String(value ?? '') }
    }
    editor.setValue({ id: target.id, ...patch }, { history: false, doEvent: false, render: false })
  }
  function dispatch(id: string, trigger: Trigger, value?: unknown) {
    if (!active()) return
    const pen = editor.findOne(id) as StudioPen | undefined
    if (!pen || (trigger !== 'dataChange' && (pen.visible === false || pen.widget?.disabled)))
      return
    const rules = (pen.studioEvents ?? []).filter(
      (rule) => rule.enabled && rule.trigger === trigger,
    )
    if (!rules.length) return
    const eventValue = value === undefined ? pen.widget?.value ?? pen.text : value
    for (const rule of rules) {
      if (!active()) break
      if (!rule.enabled || rule.trigger !== trigger || !conditionMatches(rule, eventValue)) continue
      try {
        const target = rule.targetId
          ? (editor.findOne(rule.targetId) as StudioPen | undefined)
          : pen
        const output = rule.valueSource === 'trigger' ? eventValue : rule.value
        if (rule.action === 'navigate') {
          if (trigger === 'dataChange') continue
          options.navigate(rule.pageId)
          break
        }
        if (rule.action === 'link') {
          if (trigger === 'dataChange') continue
          if (rule.url) window.open(safeLink(rule.url), '_blank', 'noopener,noreferrer')
          continue
        }
        if (rule.action === 'message') {
          options.notify(String(output ?? ''))
          continue
        }
        if (!target?.id) throw new Error('事件目标组件已删除，请重新选择')
        if (rule.action === 'toggleVisible')
          editor.setValue(
            { id: target.id, visible: target.visible === false },
            { history: false, doEvent: false, render: false },
          )
        else if (rule.action === 'setProperty') setProperty(target, rule, output)
        else if (rule.action === 'startAnimation') play(target.id)
        else if (rule.action === 'pauseAnimation') pause(target.id)
        else if (rule.action === 'stopAnimation') stop(target.id)
      } catch (cause) {
        options.notify((cause as Error).message, true)
      }
    }
    refresh()
  }
  function dataChanged(id: string, value: unknown) {
    const existed = readValues.has(id),
      previous = readValues.get(id)
    readValues.set(id, value)
    if (!existed || !Object.is(previous, value)) {
      const pen = editor.findOne(id) as StudioPen | undefined
      if (active() && pen?.binding && pen.studioAnimation?.followBinding && isProcessAnimation(pen)) {
        const output = scaleValue(value as PointValue, pen.binding.readSign, pen.binding.readFactor)
        if (running(output)) play(id); else stop(id)
      }
      dispatch(id, 'dataChange', value)
    }
  }
  const handlers = (['click', 'dblclick', 'enter', 'leave'] as const).map((trigger) => {
    const handler = (event?: Pen | { pen?: Pen }) => {
      const pen =
        trigger === 'click' || trigger === 'dblclick'
          ? (event as { pen?: Pen } | undefined)?.pen
          : (event as Pen | undefined)
      if (pen?.id && !(pen as StudioPen).widget) dispatch(pen.id, trigger)
    }
    return [trigger, handler] as const
  })
  for (const [name, handler] of handlers) editor.on(name, handler)
  return {
    dispatch,
    dataChanged,
    play,
    pause,
    resume,
    stop,
    start() {
      enabled = true
      readValues.clear()
      for (const pen of editor.store.data.pens as StudioPen[])
        if (pen.studioAnimation?.autoPlay && pen.id && !(pen.studioAnimation.followBinding && isProcessAnimation(pen))) play(pen.id)
    },
    end() {
      enabled = false
      options.processAnimations?.stop()
      cancelAnimationFrame(frame)
      frame = 0
      if (editor.store.animates.size) editor.stopAnimate()
      animated.clear()
      readValues.clear()
    },
    dispose() {
      this.end()
      for (const [name, handler] of handlers) editor.off(name, handler)
    },
  }
}
