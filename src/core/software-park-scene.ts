import lights from '../assets/park-effects.json' with { type: 'json' }
import { createEventRule, defaultAnimation, type EventRule } from './behaviors'
import { createWidget } from './widgets'
import { uid, type StudioPen } from './types'

// All coordinates refer to the original 1920×1080 plate, never the thumbnail.
export const parkWaterAreas = [
  { label: '园区池塘水面', mode: 'surface' as const, points: [[615,716],[647,708],[685,700],[713,701],[746,707],[749,718],[736,725],[719,729],[712,741],[708,752],[692,761],[663,763],[643,757],[636,747],[624,741],[612,734]] },
  { label: '园区下层叠水', mode: 'fall' as const, points: [[720,675],[754,679],[753,698],[720,694]] },
  { label: '园区上层叠水', mode: 'fall' as const, points: [[744,651],[772,655],[770,663],[744,658]] },
] as const

function waterPen(area: typeof parkWaterAreas[number]): StudioPen {
  const x = Math.min(...area.points.map(p => p[0]!)), y = Math.min(...area.points.map(p => p[1]!))
  const width = Math.max(...area.points.map(p => p[0]!)) - x, height = Math.max(...area.points.map(p => p[1]!)) - y
  const id = uid()
  return {
    id, name: 'line', label: area.label, type: 1, close: true, lineName: 'line',
    x, y, width, height, lineWidth: 0, color: '#effaff', fromArrow: '', toArrow: '',
    anchors: area.points.map(([px,py], i) => ({ id: String(i), penId: id, x: (px! - x) / width, y: (py! - y) / height })),
    studioAnimation: { ...defaultAnimation, kind: 'water', waterMode: area.mode, duration: area.mode === 'surface' ? 6200 : 1700, amplitude: 1.4, color: '#effaff' },
  }
}

export function addSoftwareParkEffects(pens: StudioPen[]) {
  const water = parkWaterAreas.map(waterPen)
  const windows: StudioPen = { id: uid(), name: 'rectangle', label: '园区楼宇灯光', studioLight: 'windows', image: lights.windows, imageRatio: false, x: 0, y: 0, width: 1920, height: 1080, lineWidth: 0, visible: false }
  const landscape: StudioPen = { ...windows, id: uid(), label: '园区步道灯光', studioLight: 'landscape', image: lights.landscape }
  pens.push(...water, windows, landscape, parkWindowShade(),
    { id: uid(), name: 'text', label: '园区控制标题', text: '园区运行控制', x: 1360, y: 230, width: 420, height: 48, fontSize: 28, textColor: '#2d4760', textAlign: 'left' },
  )
  const groups = [
    { title: '水景循环', targets: water, on: '启动水景', off: '停止水景', running: '流动中', initial: true },
    { title: '楼宇照明', targets: [windows], on: '开启楼宇灯', off: '关闭楼宇灯', running: '已开启', initial: false },
    { title: '步道照明', targets: [landscape], on: '开启步道灯', off: '关闭步道灯', running: '已开启', initial: false },
  ]
  for (const [index, group] of groups.entries()) {
    const y = 300 + index * 165, stateId = uid(), waterGroup = index === 0
    const stateRules = (on: boolean): EventRule[] => (['text', 'textColor'] as const).map(property => ({
      ...createEventRule(uid()), action: 'setProperty', targetId: stateId, property,
      value: property === 'text' ? on ? group.running : waterGroup ? '已停止' : '已关闭' : on ? '#287f64' : '#64748b',
    }))
    pens.push(
      { id: uid(), name: 'rectangle', label: group.title + '卡片', x: 1360, y, width: 420, height: 145, borderRadius: .08, background: '#f4f8fc', color: '#c8d6e4', lineWidth: 1 },
      { id: uid(), name: 'text', label: group.title + '标题', text: group.title, x: 1380, y: y + 12, width: 160, height: 34, fontSize: 18, textColor: '#637d96', textAlign: 'left' },
      { id: stateId, name: 'text', label: group.title + '状态', text: group.initial ? group.running : '已关闭', x: 1540, y: y + 12, width: 220, height: 34, fontSize: 24, fontWeight: '600', textColor: group.initial ? '#287f64' : '#64748b', textAlign: 'right' },
    )
    // The first water layer is the group's telemetry source. A light layer can
    // bind its own switch point without affecting any other lighting circuit.
    group.targets[0]!.studioEvents = [
      ...(['>', '<', '='] as const).flatMap(condition => stateRules(condition !== '=').map(rule => ({ ...rule, trigger: 'dataChange' as const, condition, compareValue: '0' }))),
      ...(['true', 'false'] as const).flatMap(compareValue => stateRules(compareValue === 'true').map(rule => ({ ...rule, trigger: 'dataChange' as const, condition: '=' as const, compareValue }))),
    ]
    for (const [col, on] of [true, false].entries()) {
      const text = on ? group.on : group.off
      pens.push({
        id: uid(), name: 'studioWidget', label: text, x: 1380 + col * 200, y: y + 76, width: 180, height: 48, text: '', lineWidth: 0,
        widget: { ...createWidget('button', text), content: text, theme: 'light', color: on ? '#3868a8' : '#64748b' },
        studioEvents: [
          ...group.targets.map(target => waterGroup
            ? { ...createEventRule(uid()), action: on ? 'startAnimation' as const : 'stopAnimation' as const, targetId: target.id! }
            : { ...createEventRule(uid()), action: 'setProperty' as const, targetId: target.id!, property: 'visible' as const, value: String(on) }),
          ...stateRules(on),
        ],
      })
    }
  }
  pens.push({ id: uid(), name: 'text', label: '园区控制说明', text: '水景、楼宇灯与步道灯可独立控制', x: 1360, y: 825, width: 420, height: 32, fontSize: 16, textColor: '#637d96', textAlign: 'left' })
  return pens
}

const shadeLabel = '园区窗灯熄灭底色'
function parkWindowShade(): StudioPen {
  return { id: uid(), name: 'rectangle', label: shadeLabel, image: lights.windowsOff, imageRatio: false, x: 0, y: 0, width: 1920, height: 1080, lineWidth: 0, locked: 1 }
}
export function isSoftwareParkBackground(pen: StudioPen) {
  return pen.studioBackground === 'software_park' || (!!pen.image && /(?:^|\/)scene-backgrounds\/v\d+\/software_park\.jpg(?:[?#].*)?$/i.test(pen.image))
}

/** Align effect masks to the actual bitmap content, including resized plates. */
function alignEffect(pen: StudioPen, background: StudioPen) {
  let width = background.width ?? 1920, height = background.height ?? 1080
  const cx = (background.x ?? 0) + width / 2, cy = (background.y ?? 0) + height / 2
  if (background.imageRatio) { const fit = Math.min(width / 1920, height / 1080); width = fit * 1920; height = fit * 1080 }
  const angle = (background.rotate ?? 0) * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle)
  const point = (x: number, y: number) => {
    const dx = (x / 1920 - .5) * width * (background.flipX ? -1 : 1)
    const dy = (y / 1080 - .5) * height * (background.flipY ? -1 : 1)
    return { x: cx + dx * cos - dy * sin, y: cy + dx * sin + dy * cos }
  }
  if (pen.type && pen.anchors) {
    const points = pen.anchors.map(anchor => ({ ...anchor, ...point((pen.x ?? 0) + anchor.x * (pen.width ?? 0), (pen.y ?? 0) + anchor.y * (pen.height ?? 0)) }))
    const x = Math.min(...points.map(p => p.x)), y = Math.min(...points.map(p => p.y))
    const w = Math.max(.001, Math.max(...points.map(p => p.x)) - x), h = Math.max(.001, Math.max(...points.map(p => p.y)) - y)
    Object.assign(pen, { x, y, width: w, height: h, anchors: points.map(p => ({ ...p, x: (p.x - x) / w, y: (p.y - y) / h })) })
  } else {
    const center = point((pen.x ?? 0) + (pen.width ?? 0) / 2, (pen.y ?? 0) + (pen.height ?? 0) / 2)
    pen.width = (pen.width ?? 0) * width / 1920; pen.height = (pen.height ?? 0) * height / 1080
    pen.x = center.x - pen.width / 2; pen.y = center.y - pen.height / 2; pen.rotate = background.rotate ?? 0
    if (pen.image) { pen.flipX = background.flipX; pen.flipY = background.flipY }
  }
  return pen
}

/** Add only missing built-in layers; keep custom controls, bindings and layout. */
export function softwareParkEffectAdditions(pens: StudioPen[], background: StudioPen) {
  const template = addSoftwareParkEffects([])
  const existing = new Map(pens.map(pen => [pen.label, pen]))
  const ids = new Map(template.map(pen => [pen.id!, existing.get(pen.label)?.id ?? pen.id!]))
  return template.filter(pen => !existing.has(pen.label)).map(pen => {
    pen.studioEvents = pen.studioEvents?.map(event => ({ ...event, targetId: ids.get(event.targetId) ?? event.targetId }))
    return alignEffect(pen, background)
  })
}

function checksum(value: string) {
  let hash = 2166136261
  for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619)
  return hash >>> 0
}

/** Only expand the untouched three-layer preset, preserving customized pages. */
export function upgradeBasicSoftwarePark(pens: StudioPen[]) {
  const background = pens.find(isSoftwareParkBackground)
  if (!background) return
  if ((pens.length === 1 || (pens.length === 3 && pens[1]?.label === '场景标题' && pens[2]?.label === '场景说明'))) {
    pens.push(...softwareParkEffectAdditions(pens, background))
    return
  }
  // Migrate only the exact previously generated glow sprite, never custom art.
  for (const pen of pens) if (pen.studioLight === 'windows' && pen.image?.length === 69878 && checksum(pen.image) === 4079180686) pen.image = lights.windows
  if (pens.some(pen => pen.studioLight === 'windows') && !pens.some(pen => pen.label === shadeLabel)) {
    const after = Math.max(...pens.map((pen, index) => pen.studioLight ? index : -1))
    pens.splice(after + 1, 0, alignEffect(parkWindowShade(), background))
  }
}
