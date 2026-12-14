import type { Meta2d, Pen } from '@meta2d/core'
import type { StudioPen } from './types'
import { uid } from './types'
import { widgetSymbols } from './widgets'
import { deviceSymbols, registerDeviceSymbols } from './devices'
import { modelSymbols } from './models'
import { processAnimationSymbols } from './process-presets'

export interface SymbolDefinition {
  key: string
  label: string
  group: string
  category?: string
  icon: string
  pen: StudioPen
}

export const symbols: SymbolDefinition[] = [
  {
    key: 'rectangle',
    label: '矩形',
    group: '基础图形',
    icon: 'square',
    pen: {
      name: 'rectangle',
      width: 160,
      height: 90,
      borderRadius: 0.08,
      text: '矩形',
      background: '#eff4ff',
      color: '#7295ec',
    },
  },
  {
    key: 'circle',
    label: '圆形',
    group: '基础图形',
    icon: 'circle',
    pen: {
      name: 'circle',
      width: 90,
      height: 90,
      text: '圆形',
      background: '#eaf8f2',
      color: '#46ae89',
    },
  },
  {
    key: 'diamond',
    label: '菱形',
    group: '基础图形',
    icon: 'diamond',
    pen: {
      name: 'diamond',
      width: 120,
      height: 100,
      text: '判断',
      background: '#fff5e6',
      color: '#db9d43',
    },
  },
  {
    key: 'text',
    label: '文本',
    group: '基础图形',
    icon: 'type',
    pen: {
      name: 'text',
      width: 180,
      height: 40,
      text: '双击编辑文本',
      fontSize: 20,
      color: '#334155',
    },
  },
  {
    key: 'pump',
    label: '水泵',
    group: '工艺组件',
    icon: 'fan',
    pen: {
      name: 'studioPump',
      width: 100,
      height: 100,
      background: '#e9f2ff',
      color: '#4b7ee1',
      lineWidth: 2,
    },
  },
  {
    key: 'valve',
    label: '阀门',
    group: '工艺组件',
    icon: 'valve',
    pen: {
      name: 'studioValve',
      width: 88,
      height: 72,
      background: '#ecf8f4',
      color: '#45a78a',
      lineWidth: 2,
    },
  },
  {
    key: 'tank',
    label: '储罐',
    group: '工艺组件',
    icon: 'database',
    pen: {
      name: 'studioTank',
      width: 120,
      height: 160,
      background: '#eaf2ff',
      color: '#7899c7',
      lineWidth: 2,
    },
  },
  {
    key: 'status',
    label: '状态指示',
    group: '数据组件',
    icon: 'activity',
    pen: {
      name: 'rectangle',
      width: 110,
      height: 34,
      borderRadius: 0.5,
      text: '运行中',
      background: '#e8f7f0',
      color: '#e8f7f0',
      textColor: '#218367',
      fontSize: 14,
      binding: { pointId: 'pump.running', mode: 'status', suffix: '' },
    },
  },
  {
    key: 'value',
    label: '数值显示',
    group: '数据组件',
    icon: 'gauge',
    pen: {
      name: 'rectangle',
      width: 170,
      height: 70,
      borderRadius: 0.1,
      text: '24.6 °C',
      fontSize: 28,
      background: '#f4f7fc',
      color: '#e5eaf3',
      binding: { pointId: 'water.temperature', mode: 'value', suffix: ' °C' },
    },
  },
  ...widgetSymbols,
  ...deviceSymbols,
  ...modelSymbols,
  ...processAnimationSymbols,
]

export function createSymbol(key: string, x: number, y: number): StudioPen {
  const symbol = symbols.find((item) => item.key === key) ?? symbols[0]!
  return {
    fontSize: 16,
    textColor: '#334155',
    lineWidth: 1.5,
    ...structuredClone(symbol.pen),
    id: uid(),
    label: symbol.label,
    x,
    y,
  }
}

// 自定义图元统一在此注册，不把具体设备业务写进编辑器。
export function registerSymbols(editor: Meta2d) {
  registerDeviceSymbols(editor)
  const rect = (pen: Pen) => pen.calculative!.worldRect!
  editor.register({
    studioPump(pen: Pen) {
      const { x = 0, y = 0, width: w = 0, height: h = 0 } = rect(pen)
      const p = new Path2D()
      p.arc(x + w * 0.5, y + h * 0.43, Math.min(w, h) * 0.35, 0, Math.PI * 2)
      p.moveTo(x + w * 0.39, y + h * 0.23)
      p.lineTo(x + w * 0.68, y + h * 0.43)
      p.lineTo(x + w * 0.39, y + h * 0.63)
      p.closePath()
      p.moveTo(x + w * 0.3, y + h * 0.73)
      p.lineTo(x + w * 0.22, y + h * 0.9)
      p.lineTo(x + w * 0.78, y + h * 0.9)
      p.lineTo(x + w * 0.7, y + h * 0.73)
      return p
    },
    studioValve(pen: Pen) {
      const { x = 0, y = 0, width: w = 0, height: h = 0 } = rect(pen)
      const p = new Path2D()
      p.moveTo(x, y + h * 0.3)
      p.lineTo(x + w, y + h)
      p.lineTo(x + w, y + h * 0.3)
      p.lineTo(x, y + h)
      p.closePath()
      p.moveTo(x + w * 0.5, y + h * 0.65)
      p.lineTo(x + w * 0.5, y + h * 0.08)
      p.moveTo(x + w * 0.3, y + h * 0.08)
      p.lineTo(x + w * 0.7, y + h * 0.08)
      return p
    },
    studioTank(pen: Pen) {
      const { x = 0, y = 0, width: w = 0, height: h = 0 } = rect(pen)
      const p = new Path2D()
      p.moveTo(x, y + h * 0.12)
      p.bezierCurveTo(x, y - h * 0.04, x + w, y - h * 0.04, x + w, y + h * 0.12)
      p.lineTo(x + w, y + h * 0.88)
      p.bezierCurveTo(x + w, y + h * 1.04, x, y + h * 1.04, x, y + h * 0.88)
      p.closePath()
      p.moveTo(x, y + h * 0.12)
      p.bezierCurveTo(x, y + h * 0.28, x + w, y + h * 0.28, x + w, y + h * 0.12)
      return p
    },
  })
}
