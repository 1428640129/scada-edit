import type { Point } from '@meta2d/core'
import assets from '../assets/chiller-animation.json' with { type: 'json' }
import layout from './chiller-layout.json' with { type: 'json' }
import { blankData } from './demo'
import { normalizeSettings } from './page-settings'
import { defaultAnimation, createEventRule } from './behaviors'
import { createWidget } from './widgets'
import { uid, type StudioPage, type StudioPen } from './types'

const scale = 1920 / 1672
const x = (value: number) => value * scale
const y = (value: number) => (value - .25) * scale

function pipe(preset: typeof layout.pipes[number], index: number): StudioPen {
  const id = uid(), tokens = preset.d.match(/[MLQ]|-?\d+(?:\.\d+)?/g)!, anchors: Point[] = []
  let cursor = 0
  while (cursor < tokens.length) {
    const command = tokens[cursor++]!
    if (command === 'Q') anchors.at(-1)!.next = { x: x(Number(tokens[cursor++])), y: y(Number(tokens[cursor++])) }
    anchors.push({ id: String(anchors.length), penId: id, x: x(Number(tokens[cursor++])), y: y(Number(tokens[cursor++])) })
  }
  const points = anchors.flatMap(anchor => anchor.next ? [anchor, anchor.next] : [anchor])
  const left = Math.min(...points.map(p => p.x)), top = Math.min(...points.map(p => p.y))
  const width = Math.max(...points.map(p => p.x)) - left, height = Math.max(...points.map(p => p.y)) - top
  const normalize = (point: Point): Point => ({ ...point, x: width ? (point.x - left) / width : 0, y: height ? (point.y - top) / height : 0 })
  const color = preset.family === 'blue' ? '#bfe8fa' : '#c5ecda'
  return {
    id, name: 'line', type: 1, label: `${preset.family === 'blue' ? '蓝色' : '青色'}水流 ${index + 1}`,
    x: left, y: top, width, height, lineName: 'curve', lineWidth: preset.width * 1.8 * scale,
    color, fromArrow: '', toArrow: '', text: '',
    anchors: anchors.map(anchor => ({ ...normalize(anchor), ...(anchor.next ? { next: normalize(anchor.next) } : {}) })),
    studioAnimation: { ...defaultAnimation, kind: 'fluid', duration: 4800, reverse: preset.dir < 0, color },
  }
}

// All overlays remain normal editable pens; the shared background is not a GIF.
export function createChillerScenePage(): StudioPage {
  const pens: StudioPen[] = [
    { id: uid(), name: 'rectangle', label: '冷站底图', studioBackground: 'chiller_plant', image: assets.background, imageRatio: false, lineWidth: 0, x: 0, y: 0, width: 1920, height: 1080, locked: 1 },
    ...layout.pipes.map(pipe),
  ]
  for (const [index, fan] of layout.fans.entries()) pens.push({
    id: uid(), name: 'rectangle', label: `机组 ${Math.floor(index / 3) + 1} · 风扇 ${index % 3 + 1}`,
    image: assets.rotor, imageRatio: false, lineWidth: 0,
    x: x(fan.cx - fan.rx), y: y(fan.cy - fan.ry), width: x(fan.rx * 2), height: x(fan.ry * 2), rotate: 8,
    studioAnimation: { ...defaultAnimation, kind: 'fan', duration: 1600 },
  })
  const targets = pens.filter(pen => pen.studioAnimation).map(pen => pen.id!)
  for (const [index, action] of (['startAnimation', 'stopAnimation'] as const).entries()) pens.push({
    id: uid(), name: 'studioWidget', label: index ? '停止冷站' : '启动冷站',
    x: 1370, y: 300 + index * 90, width: 360, height: 60, lineWidth: 0, text: '',
    widget: { ...createWidget('button', index ? '停止冷站' : '启动冷站'), content: index ? '停止冷站' : '启动冷站', theme: 'light', color: index ? '#64748b' : '#3868a8' },
    studioEvents: targets.map(targetId => ({ ...createEventRule(uid()), action, targetId })),
  })
  pens.push({ id: uid(), name: 'text', label: '冷站标题', text: '中央空调冷站', x: 48, y: 32, width: 950, height: 60, fontSize: 38, textAlign: 'left', textColor: '#2d4760' })
  pens.push({ id: uid(), name: 'text', label: '控制标题', text: '冷站控制', x: 1370, y: 220, width: 360, height: 48, fontSize: 28, textAlign: 'left', textColor: '#2d4760' })
  const data = { ...blankData(), pens, grid: false, rule: false }
  return { id: uid(), name: '冷站水流与风扇', data, settings: normalizeSettings({ theme: 'light', followAppearance: false, ruler: false, snapToGrid: false }, data) }
}
