import type { Meta2dData } from '@meta2d/core'
import { createSymbol } from './symbols'
import { uid, type StudioPen, type StudioProject } from './types'
import { canvasThemes, normalizeSettings, type PageSettings } from './page-settings'

export const blankData = (theme: PageSettings['theme'] = 'light'): Meta2dData => ({
  pens: [],
  width: 1920,
  height: 1080,
  x: 0,
  y: 0,
  scale: 1,
  origin: { x: 0, y: 0 },
  center: { x: 0, y: 0 },
  background: canvasThemes[theme].background,
  grid: theme === 'light',
  gridSize: 20,
  gridColor: canvasThemes[theme].gridColor,
  color: '#7791b2',
})
const text = (
  label: string,
  x: number,
  y: number,
  width: number,
  fontSize = 16,
  color = '#718096',
): StudioPen => ({
  id: uid(),
  name: 'text',
  label,
  text: label,
  x,
  y,
  width,
  height: 30,
  fontSize,
  textAlign: 'left',
  textColor: color,
})
const pipe = (x: number, y: number, width: number): StudioPen => ({
  id: uid(),
  name: 'line',
  label: '工艺管线',
  type: 1,
  lineName: 'line',
  x,
  y,
  width,
  height: 0,
  color: '#9bb2d4',
  lineWidth: 5,
  toArrow: 'triangleSolid',
  anchors: [
    { id: '0', x: 0, y: 0 },
    { id: '1', x: 1, y: 0 },
  ],
})

export function createDemoProject(theme: PageSettings['theme'] = 'light'): StudioProject {
  const pageId = uid()
  const pens: StudioPen[] = [
    text('循环水系统', 60, 40, 700, 28, '#24344b'),
    text('设备流程与运行概览 / 示例画布', 60, 85, 700, 14),
  ]
  const metrics = [
    { label: '供水温度', value: '24.6 °C', key: 'water.temperature', suffix: ' °C' },
    { label: '管道压力', value: '0.32 MPa', key: 'water.pressure', suffix: ' MPa' },
    { label: '瞬时流量', value: '128.5 m³/h', key: 'water.flow', suffix: ' m³/h' },
  ]
  metrics.forEach((metric, i) => {
    const x = 60 + i * 310
    pens.push({
      id: uid(),
      label: '指标背景',
      name: 'rectangle',
      x,
      y: 140,
      width: 290,
      height: 105,
      borderRadius: 0.08,
      background: '#f7f9fc',
      color: '#e7edf5',
    })
    pens.push(text(metric.label, x + 22, 151, 240, 13))
    pens.push({
      ...text(metric.value, x + 22, 190, 240, 28, '#304e77'),
      binding: { pointId: metric.key, mode: 'value', suffix: metric.suffix },
    })
  })
  pens.push(
    text('工艺流程', 60, 283, 240, 16, '#34455e'),
    pipe(225, 400, 122),
    pipe(450, 400, 130),
    pipe(677, 400, 117),
    { ...createSymbol('tank', 100, 330), width: 125, height: 150 },
    { ...createSymbol('pump', 345, 357), width: 110, height: 100 },
    { ...createSymbol('valve', 583, 353), width: 94, height: 72 },
    {
      ...createSymbol('rectangle', 795, 356),
      width: 165,
      height: 90,
      text: '用水设备',
      background: '#f0f4fb',
      color: '#a1b6d3',
    },
    text('TK-01 · 储水罐', 100, 491, 180, 13),
    text('P-01 · 循环泵', 344, 491, 180, 13),
    text('V-01 · 调节阀', 578, 491, 180, 13),
    text('HX-01 · 末端设备', 795, 491, 190, 13),
    { ...createSymbol('status', 345, 451), width: 110, height: 28, fontSize: 12 },
    { ...text('开度 75%', 588, 449, 130, 13, '#218367'), binding: undefined },
    text('流程示意 · 可选择任意图形修改，或拖入新组件', 60, 571, 900, 13, '#92a0b2'),
  )
  return {
    schema: 'xutu-studio',
    version: 1,
    id: uid(),
    name: '我的组态项目',
    activePageId: pageId,
    pages: [
      { id: pageId, name: '设备总览', data: { ...blankData(), width: 1280, height: 720, pens } },
      {
        id: uid(),
        name: '空白画布',
        data: blankData(theme),
        settings: normalizeSettings({ theme, followAppearance: true }),
      },
    ],
  }
}
