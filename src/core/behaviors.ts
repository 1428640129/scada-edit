import { isRecord } from './point-protocol'

export const animationOptions = [
  { label: '无动画', value: 'none' },
  { label: '闪烁', value: 'blink' },
  { label: '呼吸缩放', value: 'pulse' },
  { label: '持续旋转', value: 'rotate' },
  { label: '风扇叶片旋转', value: 'fan' },
  { label: '上下浮动', value: 'bounce' },
  { label: '左右摇摆', value: 'shake' },
  { label: '渐显', value: 'fade' },
  { label: '水平往返', value: 'move' },
  { label: '管线流动', value: 'flow' },
  { label: '柔和水流（无箭头）', value: 'fluid' },
  { label: '水面 / 叠水', value: 'water' },
] as const
export type AnimationKind = (typeof animationOptions)[number]['value']
export interface AnimationConfig {
  kind: AnimationKind
  duration: number
  cycles: number
  autoPlay: boolean
  reverse: boolean
  amplitude: number
  color: string
  startup?: number
  followBinding?: boolean
  waterMode?: 'surface' | 'fall'
}
export const defaultAnimation: AnimationConfig = {
  kind: 'none',
  duration: 2000,
  cycles: 0,
  autoPlay: true,
  reverse: false,
  amplitude: 20,
  color: '#4f86f7',
  startup: 1600,
  followBinding: false,
}
export function parseAnimation(raw: unknown): AnimationConfig {
  if (!isRecord(raw) || !animationOptions.some((item) => item.value === raw.kind))
    throw new Error('动画类型不支持')
  const result = { ...defaultAnimation, kind: raw.kind as AnimationKind }
  for (const [key, min, max] of [
    ['duration', 100, 60000],
    ['cycles', 0, 1000],
    ['amplitude', 1, 500],
    ['startup', 0, 10000],
  ] as const) {
    if (raw[key] !== undefined) {
      if (
        typeof raw[key] !== 'number' ||
        !Number.isFinite(raw[key]) ||
        raw[key] < min ||
        raw[key] > max
      )
        throw new Error('动画时长、次数或幅度超出范围')
      result[key] = key === 'cycles' ? Math.floor(raw[key]) : raw[key]
    }
  }
  for (const key of ['autoPlay', 'reverse', 'followBinding'] as const)
    if (typeof raw[key] === 'boolean') result[key] = raw[key]
  if (typeof raw.color === 'string' && /^#[0-9a-f]{6}$/i.test(raw.color)) result.color = raw.color
  if (raw.waterMode !== undefined) {
    if (raw.waterMode !== 'surface' && raw.waterMode !== 'fall') throw new Error('水景动画模式不支持')
    result.waterMode = raw.waterMode
  }
  return result
}
export const triggerOptions = [
  { label: '单击', value: 'click' },
  { label: '双击', value: 'dblclick' },
  { label: '鼠标移入', value: 'enter' },
  { label: '鼠标移出', value: 'leave' },
  { label: '输入值改变', value: 'change' },
  { label: '点位值变化', value: 'dataChange' },
] as const
export type Trigger = (typeof triggerOptions)[number]['value']
export const actionOptions = [
  { label: '修改属性', value: 'setProperty' },
  { label: '切换显示 / 隐藏', value: 'toggleVisible' },
  { label: '播放动画', value: 'startAnimation' },
  { label: '暂停动画', value: 'pauseAnimation' },
  { label: '停止动画', value: 'stopAnimation' },
  { label: '跳转画布', value: 'navigate' },
  { label: '打开链接', value: 'link' },
  { label: '提示消息', value: 'message' },
] as const
export type Action = (typeof actionOptions)[number]['value']
export const propertyOptions = [
  { label: '显示文字 / 标题', value: 'text' },
  { label: '控件数值', value: 'value' },
  { label: '显示状态', value: 'visible' },
  { label: '控件禁用', value: 'disabled' },
  { label: '描边 / 控件颜色', value: 'color' },
  { label: '填充颜色', value: 'background' },
  { label: '文字颜色', value: 'textColor' },
  { label: '旋转角度', value: 'rotate' },
] as const
export type EventProperty = (typeof propertyOptions)[number]['value']
export const conditionOptions = [
  { label: '始终执行', value: 'always' },
  { label: '等于', value: '=' },
  { label: '不等于', value: '!=' },
  { label: '大于', value: '>' },
  { label: '大于等于', value: '>=' },
  { label: '小于', value: '<' },
  { label: '小于等于', value: '<=' },
] as const
export interface EventRule {
  id: string
  enabled: boolean
  trigger: Trigger
  action: Action
  targetId: string
  property: EventProperty
  value: string
  valueSource: 'fixed' | 'trigger'
  condition: (typeof conditionOptions)[number]['value']
  compareValue: string
  pageId: string
  url: string
}
export function createEventRule(id: string): EventRule {
  return {
    id,
    enabled: true,
    trigger: 'click',
    action: 'toggleVisible',
    targetId: '',
    property: 'text',
    value: '',
    valueSource: 'fixed',
    condition: 'always',
    compareValue: '',
    pageId: '',
    url: '',
  }
}
export function safeLink(value: string) {
  const url = new URL(value)
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password)
    throw new Error('链接仅支持 http:// 或 https:// 地址')
  return url.href
}
export function parseEvents(raw: unknown): EventRule[] {
  if (!Array.isArray(raw) || raw.length > 30) throw new Error('每个组件最多配置 30 个事件')
  const ids = new Set<string>()
  return raw.map((item) => {
    if (!isRecord(item) || typeof item.id !== 'string' || !item.id || ids.has(item.id))
      throw new Error('事件 ID 无效或重复')
    ids.add(item.id)
    const rule = createEventRule(item.id)
    for (const [key, options] of [
      ['trigger', triggerOptions],
      ['action', actionOptions],
      ['property', propertyOptions],
      ['condition', conditionOptions],
    ] as const) {
      if (item[key] !== undefined) {
        if (!options.some((option) => option.value === item[key])) throw new Error('事件配置不支持')
        Object.assign(rule, { [key]: item[key] })
      }
    }
    for (const key of ['targetId', 'value', 'compareValue', 'pageId', 'url'] as const) {
      if (item[key] !== undefined) {
        if (typeof item[key] !== 'string' || item[key].length > 2000)
          throw new Error('事件内容格式不正确或过长')
        rule[key] = item[key]
      }
    }
    rule.enabled = item.enabled !== false
    rule.valueSource = item.valueSource === 'trigger' ? 'trigger' : 'fixed'
    if (rule.action === 'link' && rule.url) safeLink(rule.url)
    // Automatic telemetry updates may animate or change appearance, but never navigate away.
    if (rule.trigger === 'dataChange' && ['link', 'navigate'].includes(rule.action))
      throw new Error('点位变化不支持跳转，请使用单击或双击触发')
    return rule
  })
}
export function conditionMatches(rule: EventRule, value: unknown) {
  if (rule.condition === 'always') return true
  if (rule.condition === '=') return String(value) === rule.compareValue
  if (rule.condition === '!=') return String(value) !== rule.compareValue
  if (value === null || value === undefined || value === '' || rule.compareValue === '')
    return false
  const left = Number(value),
    right = Number(rule.compareValue)
  if (!Number.isFinite(left) || !Number.isFinite(right)) return false
  if (rule.condition === '>') return left > right
  if (rule.condition === '>=') return left >= right
  if (rule.condition === '<') return left < right
  return left <= right
}
