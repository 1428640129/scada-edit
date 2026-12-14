import assets from '../assets/chiller-animation.json' with { type: 'json' }
import { createEventRule, defaultAnimation, type EventRule } from './behaviors'
import { createWidget } from './widgets'
import { uid, type StudioPen } from './types'

// Aperture calibration in the 1672×941 generated plate; exported with a 0.25px vertical crop.
export const ahuFanPose = { cx: 612.5, cy: 497, rx: 15.8, ry: 13.2, rotate: 0 } as const
const scale = 1920 / 1672

export function addAhuFanControls(pens: StudioPen[]) {
  const fanId = uid(), stateId = uid()
  const stateRule = (running: boolean, property: 'text' | 'textColor'): EventRule => ({
    ...createEventRule(uid()), action: 'setProperty', targetId: stateId, property,
    value: property === 'text' ? (running ? '运行中' : '已停止') : (running ? '#287f64' : '#64748b'),
  })
  const fan: StudioPen = {
    id: fanId, name: 'rectangle', label: '新风机离心叶轮', image: assets.rotor,
    imageRatio: false, lineWidth: 0,
    x: (ahuFanPose.cx - ahuFanPose.rx) * scale,
    y: (ahuFanPose.cy - ahuFanPose.ry - .25) * scale,
    width: ahuFanPose.rx * 2 * scale, height: ahuFanPose.ry * 2 * scale, rotate: ahuFanPose.rotate,
    studioAnimation: { ...defaultAnimation, kind: 'fan', duration: 1700, startup: 1600, autoPlay: false },
    studioEvents: [
      ...(['>', '<='] as const).flatMap(condition => (['text', 'textColor'] as const).map(property => ({
        ...stateRule(condition === '>', property), trigger: 'dataChange' as const, condition, compareValue: '0',
      }))),
      ...(['true', 'false'] as const).flatMap(compareValue => (['text', 'textColor'] as const).map(property => ({
        ...stateRule(compareValue === 'true', property), trigger: 'dataChange' as const, condition: '=' as const, compareValue,
      }))),
    ],
  }
  pens.push(fan,
    { id: uid(), name: 'text', label: '新风机控制标题', text: '新风机控制', x: 1360, y: 230, width: 420, height: 48, fontSize: 28, textColor: '#2d4760', textAlign: 'left' },
    { id: uid(), name: 'rectangle', label: '风机状态卡片', x: 1360, y: 300, width: 420, height: 125, borderRadius: .1, background: '#f4f8fc', color: '#c8d6e4', lineWidth: 1 },
    { id: uid(), name: 'text', label: '风机状态标题', text: '风机状态', x: 1380, y: 315, width: 380, height: 28, fontSize: 16, textColor: '#637d96', textAlign: 'left' },
    { id: stateId, name: 'text', label: '新风机运行状态', text: '已停止', x: 1380, y: 350, width: 380, height: 48, fontSize: 30, fontWeight: '600', textColor: '#64748b', textAlign: 'left' },
  )
  for (const [index, running] of [true, false].entries()) {
    const text = running ? '启动新风机' : '停止新风机'
    pens.push({
      id: uid(), name: 'studioWidget', label: text, x: 1360, y: 465 + index * 90, width: 420, height: 62,
      lineWidth: 0, text: '',
      widget: { ...createWidget('button', text), content: text, theme: 'light', color: running ? '#3868a8' : '#64748b' },
      studioEvents: [
        { ...createEventRule(uid()), action: running ? 'startAnimation' : 'stopAnimation', targetId: fanId },
        stateRule(running, 'text'), stateRule(running, 'textColor'),
      ],
    })
  }
  return pens
}

/** Upgrade only the original three-pen preset; keep customized scenes and existing controls intact. */
export function upgradeBasicAhuScene(pens: StudioPen[]) {
  // Replace the exact first draft only; preserve any user-supplied rotor artwork.
  for (const pen of pens) {
    if (pen.label !== '新风机离心叶轮' || !pen.image || pen.image.length !== 132814) continue
    let checksum = 2166136261
    for (let i = 0; i < pen.image.length; i++) checksum = Math.imul(checksum ^ pen.image.charCodeAt(i), 16777619)
    if ((checksum >>> 0) === 2527246936) pen.image = assets.rotor
  }
  if (pens.length === 3 && pens[0]?.studioBackground === 'ahu_fresh_air' &&
    pens[1]?.label === '场景标题' && pens[2]?.label === '场景说明') addAhuFanControls(pens)
}
