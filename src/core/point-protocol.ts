import type { DataPoint, PointBinding, PointValue, StudioPen } from './types'

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)
export const textId = (value: unknown) => String(value ?? '').trim()

// Quote unsafe integer tokens before JSON.parse, without touching numbers inside strings.
export function parseLegacyJson(text: string): unknown {
  return JSON.parse(
    text.replace(/"(?:\\.|[^"\\])*"|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g, (token) => {
      if (token.startsWith('"') || !/^-?\d+$/.test(token)) return token
      return Number.isSafeInteger(Number(token)) ? token : JSON.stringify(token)
    }),
  )
}
export function pointValue(value: unknown): PointValue | undefined {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (isRecord(value)) {
    for (const key of ['value', 'pointValue', 'val']) {
      if (Object.hasOwn(value, key)) return pointValue(value[key])
    }
  }
  return undefined
}
export function normalizePointValues(payload: unknown): Record<string, PointValue> {
  const result: Record<string, PointValue> = Object.create(null)
  if (
    isRecord(payload) &&
    !Object.hasOwn(payload, 'pointId') &&
    (isRecord(payload.data) || Array.isArray(payload.data))
  )
    return normalizePointValues(payload.data)
  if (Array.isArray(payload)) {
    for (const row of payload) {
      if (!isRecord(row)) continue
      const id = textId(row.pointId ?? row.point_id ?? row.id)
      const value = pointValue(row)
      if (id && value !== undefined) result[id] = value
    }
  } else if (isRecord(payload)) {
    if (Object.hasOwn(payload, 'pointId')) {
      const value = pointValue(payload)
      if (value !== undefined) result[textId(payload.pointId)] = value
    } else {
      for (const [id, raw] of Object.entries(payload)) {
        const value = pointValue(raw)
        if (value !== undefined) result[id] = value
      }
    }
  }
  return result
}
export function normalizePoint(
  row: Record<string, unknown>,
  context: Partial<DataPoint> = {},
): DataPoint | undefined {
  const id = textId(row.pointId ?? row.point_id ?? row.id)
  if (!id) return
  return {
    ...context,
    id,
    name: textId(row.pointName ?? row.point_name ?? row.name ?? row.label) || id,
    pointNum: textId(row.pointNum ?? row.point_no ?? context.pointNum),
    gatewayId: textId(row.gatewayId ?? context.gatewayId),
    unit: textId(row.unit ?? context.unit),
    description: textId(row.pointDescribe ?? row.pointDesc ?? row.description),
    value: pointValue(row) ?? null,
  }
}
export function devicePoints(device: Record<string, unknown>): DataPoint[] {
  const model =
    typeof device.thingModel === 'string' ? parseLegacyJson(device.thingModel) : device.thingModel
  if (!isRecord(model) || !Array.isArray(model.properties)) return []
  return model.properties
    .filter(isRecord)
    .map((row) =>
      normalizePoint(row, {
        deviceId: textId(device.deviceId ?? device.id),
        deviceName: textId(device.deviceName ?? device.name),
        gatewayId: textId(device.gatewayId),
      }),
    )
    .filter((p): p is DataPoint => !!p)
}
export function scaleValue(value: PointValue, sign?: string, factor?: number): PointValue {
  if (!sign && factor === undefined) return value
  if (value === null || value === '' || typeof value === 'boolean') return value
  const number = Number(value)
  if (!Number.isFinite(number)) return value
  const multiplier = factor ?? 1
  let result = number
  switch (sign || '*') {
    case '*':
    case '×':
    case 'x':
    case 'X':
      result = number * multiplier
      break
    case '+':
      result = number + multiplier
      break
    case '-':
      result = number - multiplier
      break
    case '/':
    case '÷':
      if (!multiplier) throw new Error('标度化因子不能为 0')
      result = number / multiplier
      break
  }
  if (!Number.isFinite(result)) throw new Error('计算结果超出数值范围')
  return result
}
export const running = (value: PointValue) =>
  value === true ||
  String(value).toLowerCase() === 'true' ||
  (value !== null && value !== '' && Number.isFinite(Number(value)) && Number(value) !== 0)
export function parseBinding(value: unknown): PointBinding {
  if (
    !isRecord(value) ||
    typeof value.pointId !== 'string' ||
    !value.pointId.trim() ||
    !['value', 'status'].includes(String(value.mode))
  )
    throw new Error('点位绑定格式不正确')
  const binding: PointBinding = {
    pointId: value.pointId,
    mode: value.mode as PointBinding['mode'],
    suffix: String(value.suffix ?? ''),
  }
  for (const key of ['name', 'gatewayId', 'pointNum', 'deviceId', 'deviceName'] as const)
    if (typeof value[key] === 'string') binding[key] = value[key]
  if (value.source === 'mqtt' || value.source === 'demo') binding.source = value.source
  if (value.access === 'readwrite' || value.access === 'readonly') binding.access = value.access
  for (const key of ['readFactor', 'writeFactor', 'decimals'] as const)
    if (typeof value[key] === 'number' && Number.isFinite(value[key]))
      binding[key] =
        key === 'decimals' ? Math.max(0, Math.min(8, Math.round(value[key]))) : value[key]
  for (const key of ['readSign', 'writeSign'] as const)
    if (['', '*', '/', '+', '-'].includes(String(value[key]))) binding[key] = String(value[key])
  if (['set0', 'set1', 'toggle', 'custom'].includes(String(value.action)))
    binding.action = value.action as PointBinding['action']
  if (typeof value.controlValue === 'number' || typeof value.controlValue === 'string')
    binding.controlValue = value.controlValue
  if (Array.isArray(value.mappings))
    binding.mappings = value.mappings
      .slice(0, 100)
      .filter(isRecord)
      .map((row) => ({
        operator: ['=', '!=', '>', '>=', '<', '<='].includes(String(row.operator))
          ? (row.operator as '=')
          : '=',
        value: String(row.value ?? ''),
        text: String(row.text ?? ''),
        color: /^#[\da-f]{6}$/i.test(String(row.color)) ? String(row.color) : '#218367',
      }))
  return binding
}
export function mappedStatus(binding: PointBinding, value: PointValue) {
  return binding.mappings?.find((row) => {
    const equal =
      String(value) === row.value ||
      (value !== null && value !== '' && row.value !== '' && Number(value) === Number(row.value))
    if (row.operator === '=') return equal
    if (row.operator === '!=') return !equal
    if (
      value === null ||
      value === '' ||
      row.value === '' ||
      !Number.isFinite(Number(value)) ||
      !Number.isFinite(Number(row.value))
    )
      return false
    const a = Number(value),
      b = Number(row.value)
    return row.operator === '>'
      ? a > b
      : row.operator === '>='
      ? a >= b
      : row.operator === '<'
      ? a < b
      : a <= b
  })
}
export function bindingPatch(pen: StudioPen, raw: PointValue): Partial<StudioPen> {
  if (pen.studioAnimation?.followBinding && ['fan', 'fluid', 'water'].includes(pen.studioAnimation.kind)) return {}
  if (pen.widget?.kind === 'chart' && pen.widget.chartSource?.source && pen.widget.chartSource.source !== 'static') return {}
  const binding = pen.binding!
  let value = scaleValue(raw, binding.readSign, binding.readFactor)
  if (pen.studioLight) return { visible: running(value) }
  if (
    binding.decimals !== undefined &&
    value !== null &&
    value !== '' &&
    Number.isFinite(Number(value))
  )
    value = Number(value).toFixed(binding.decimals)
  const mapping = mappedStatus(binding, value)
  if (pen.widget) {
    const widget = structuredClone(pen.widget)
    const numeric = Number(value)
    widget.value =
      pen.widget.kind === 'switch' ? running(value) : mapping ? mapping.text : value ?? ''
    if (binding.suffix) widget.unit = binding.suffix
    if (mapping) widget.color = mapping.color
    if (
      widget.kind === 'chart' &&
      !widget.chartKind.includes('gauge') &&
      value !== null &&
      value !== '' &&
      Number.isFinite(numeric) &&
      widget.chartData.series[0]
    ) {
      const series = widget.chartData.series[0]
      series.values = [...series.values.slice(1), numeric]
    }
    return { widget }
  }
  if (mapping) return { text: mapping.text, textColor: mapping.color }
  if (binding.mode === 'status') {
    const on = running(value)
    return {
      text: on ? '运行中' : '已停止',
      background: on ? '#e8f7f0' : '#f1f3f7',
      color: on ? '#e8f7f0' : '#f1f3f7',
      textColor: on ? '#218367' : '#778295',
    }
  }
  return { text: `${value ?? '—'}${binding.suffix}` }
}
