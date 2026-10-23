import { blankData } from './demo'
import { normalizeSettings, canvasThemes } from './page-settings'
import { uid, type StudioPage, type StudioPen } from './types'

export interface LayoutCell {
  x: number
  y: number
  w: number
  h: number
}
export interface LayoutTemplate {
  id: string
  name: string
  description: string
  cells: LayoutCell[]
}
const cell = (x: number, y: number, w: number, h: number): LayoutCell => ({ x, y, w, h })
export const layoutTemplates: LayoutTemplate[] = [
  {
    id: 'overview',
    name: '两侧信息栏',
    description: '中央上下分区与两侧信息',
    cells: [
      cell(0, 0, 0.23, 0.31),
      cell(0, 0.345, 0.23, 0.31),
      cell(0, 0.69, 0.23, 0.31),
      cell(0.26, 0, 0.48, 0.31),
      cell(0.26, 0.345, 0.48, 0.655),
      cell(0.77, 0, 0.23, 0.31),
      cell(0.77, 0.345, 0.23, 0.31),
      cell(0.77, 0.69, 0.23, 0.31),
    ],
  },
  {
    id: 'left',
    name: '左侧信息栏',
    description: '左侧指标与右侧主视图',
    cells: [
      cell(0, 0, 0.29, 0.31),
      cell(0, 0.345, 0.29, 0.31),
      cell(0, 0.69, 0.29, 0.31),
      cell(0.32, 0, 0.68, 1),
    ],
  },
  {
    id: 'right',
    name: '右侧信息栏',
    description: '左侧主视图与右侧指标',
    cells: [
      cell(0, 0, 0.68, 1),
      cell(0.71, 0, 0.29, 0.31),
      cell(0.71, 0.345, 0.29, 0.31),
      cell(0.71, 0.69, 0.29, 0.31),
    ],
  },
  {
    id: 'quad',
    name: '四宫格',
    description: '四个均等内容分区',
    cells: [
      cell(0, 0, 0.485, 0.48),
      cell(0.515, 0, 0.485, 0.48),
      cell(0, 0.52, 0.485, 0.48),
      cell(0.515, 0.52, 0.485, 0.48),
    ],
  },
  {
    id: 'vertical',
    name: '上下分区',
    description: '顶部概览与底部详情',
    cells: [cell(0, 0, 1, 0.47), cell(0, 0.51, 1, 0.49)],
  },
  {
    id: 'columns',
    name: '双列布局',
    description: '并排对比两组内容',
    cells: [cell(0, 0, 0.485, 1), cell(0.515, 0, 0.485, 1)],
  },
  {
    id: 'focus',
    name: '中央主视图',
    description: '重点画面与底部三组指标',
    cells: [
      cell(0, 0, 1, 0.67),
      cell(0, 0.71, 0.31, 0.29),
      cell(0.345, 0.71, 0.31, 0.29),
      cell(0.69, 0.71, 0.31, 0.29),
    ],
  },
  {
    id: 'six',
    name: '六宫格',
    description: '六组设备或业务指标',
    cells: [
      cell(0, 0, 0.31, 0.48),
      cell(0.345, 0, 0.31, 0.48),
      cell(0.69, 0, 0.31, 0.48),
      cell(0, 0.52, 0.31, 0.48),
      cell(0.345, 0.52, 0.31, 0.48),
      cell(0.69, 0.52, 0.31, 0.48),
    ],
  },
]

export function createTemplatePage(template: LayoutTemplate, theme: 'light' | 'dark'): StudioPage {
  const settings = normalizeSettings({
    width: 1920,
    height: 1080,
    theme,
    followAppearance: true,
  })
  const dark = theme === 'dark'
  const pens: StudioPen[] = [
    {
      id: uid(),
      name: 'text',
      label: '页面标题',
      text: '可视化监控中心',
      x: 64,
      y: 36,
      width: 1792,
      height: 64,
      fontSize: 36,
      fontWeight: '600',
      textColor: dark ? '#d4deef' : '#283e62',
    },
    {
      id: uid(),
      name: 'rectangle',
      label: '标题装饰线',
      x: 64,
      y: 116,
      width: 1792,
      height: 3,
      background: '#3d77ea',
      color: '#3d77ea',
    },
  ]
  template.cells.forEach((c, index) => {
    const x = 64 + c.x * 1792,
      y = 155 + c.y * 864,
      width = c.w * 1792,
      height = c.h * 864
    pens.push({
      id: uid(),
      name: 'rectangle',
      label: `内容区域 ${index + 1}`,
      x,
      y,
      width,
      height,
      borderRadius: 0.03,
      background: dark ? '#242d3b' : '#f6f9fe',
      color: dark ? '#39485d' : '#dce6f4',
      lineWidth: 1.5,
    })
    pens.push({
      id: uid(),
      name: 'text',
      label: `区域标题 ${index + 1}`,
      text: `区域 ${String(index + 1).padStart(2, '0')}`,
      x: x + 24,
      y: y + 16,
      width: width - 48,
      height: 36,
      fontSize: 20,
      textAlign: 'left',
      textColor: dark ? '#9ab6de' : '#6080b3',
    })
  })
  return {
    id: uid(),
    name: template.name,
    settings,
    data: {
      ...blankData(),
      width: settings.width,
      height: settings.height,
      background: canvasThemes[theme].background,
      gridColor: canvasThemes[theme].gridColor,
      grid: false,
      pens,
    },
  }
}
