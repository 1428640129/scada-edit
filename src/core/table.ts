import { isRecord, parseBinding, scaleValue, textId } from './point-protocol'
import type { PointBinding, PointValue } from './types'
import type { WidgetConfig } from './widgets'

export interface TableMapping {
  value: string
  operator?: '=' | '!=' | '>' | '>=' | '<' | '<='
  label?: string
  imageUrl?: string
  ossId?: string
}
export interface TableDisplay {
  cellType?: 'text' | 'image'
  imageMappings?: TableMapping[]
  imageWidth?: number
  imageHeight?: number
  displayFormat?: string
  computeSign?: string
  scalingFactor?: number
  decimalPlaces?: number
  clickOutput?: {
    dispatchType?: '' | 'switch' | 'multi' | 'analog'
    action?: '' | 'set0' | 'set1' | 'toggle' | 'custom'
    controlValue?: string | number
    options?: { label: string; value: string }[]
    computeSign?: string
    scalingFactor?: number
  }
}
export interface TableColumn extends TableDisplay {
  key: string
  title: string
  width?: string | number
  align?: 'left' | 'center' | 'right'
}
export interface TableCell extends TableDisplay {
  row: number
  key: string
  binding?: PointBinding
  static?: boolean
}
// Cell display and point bindings are saved separately from the design row values.

export function imageUrl(value: unknown): string {
  const url = textId(value)
  return /^(https?:\/\/|data:image\/(png|jpeg|jpg|gif|webp|svg\+xml|bmp|x-icon)[;,]|\/(?!\/))/i.test(
    url,
  )
    ? url
    : ''
}
function optionalNumber(value: unknown, min = -1e12, max = 1e12) {
  if (value === undefined || value === null || value === '') return undefined
  const n = Number(value)
  if (!Number.isFinite(n) || n < min || n > max) throw new Error('表格数值设置超出范围')
  return n
}
export function parseTableDisplay(raw: Record<string, unknown>): TableDisplay {
  const result: TableDisplay = {}
  if (raw.cellType === 'image' || raw.cellType === 'text') result.cellType = raw.cellType
  for (const key of ['imageWidth', 'imageHeight'] as const)
    if (raw[key] != null) result[key] = optionalNumber(raw[key], 1, 2000)
  if (raw.decimalPlaces != null) {
    result.decimalPlaces = optionalNumber(raw.decimalPlaces, 0, 12)
    if (result.decimalPlaces != null && !Number.isInteger(result.decimalPlaces))
      throw new Error('小数位数必须是整数')
  }
  if (raw.scalingFactor != null) result.scalingFactor = optionalNumber(raw.scalingFactor)
  if (typeof raw.displayFormat === 'string') result.displayFormat = raw.displayFormat.slice(0, 120)
  if (typeof raw.computeSign === 'string' && ['', '*', '/', '+', '-'].includes(raw.computeSign))
    result.computeSign = raw.computeSign
  if (Array.isArray(raw.imageMappings)) {
    if (raw.imageMappings.length > 100) throw new Error('每列或单元格最多配置 100 条映射')
    result.imageMappings = raw.imageMappings.filter(isRecord).map((m) => ({
      value: textId(m.value),
      operator: (['=', '!=', '>', '>=', '<', '<='].includes(String(m.operator))
        ? m.operator
        : '=') as TableMapping['operator'],
      label: String(m.label ?? m.mappedValue ?? ''),
      imageUrl: imageUrl(m.imageUrl),
      ossId: textId(m.ossId),
    }))
  }
  if (isRecord(raw.clickOutput)) {
    const o = raw.clickOutput
    const dispatch =
      o.dispatchType === 'click' ? 'multi' : o.dispatchType === 'input' ? 'analog' : o.dispatchType
    result.clickOutput = {
      dispatchType: (['switch', 'multi', 'analog'].includes(String(dispatch))
        ? dispatch
        : '') as NonNullable<TableDisplay['clickOutput']>['dispatchType'],
      action: (['set0', 'set1', 'toggle', 'custom'].includes(String(o.action))
        ? o.action
        : '') as NonNullable<TableDisplay['clickOutput']>['action'],
      controlValue:
        typeof o.controlValue === 'number' ? o.controlValue : String(o.controlValue ?? ''),
      computeSign: ['', '*', '/', '+', '-'].includes(String(o.computeSign))
        ? String(o.computeSign)
        : '',
      scalingFactor: optionalNumber(o.scalingFactor),
      options: Array.isArray(o.options)
        ? o.options
            .filter(isRecord)
            .slice(0, 100)
            .map((v) => ({ label: textId(v.label), value: textId(v.value ?? v.commandValue) }))
        : [],
    }
  }
  return result
}
export function parseTableColumn(raw: Record<string, unknown>): TableColumn {
  const key = textId(raw.key ?? raw.prop)
  if (!key || key.length > 80 || ['__proto__', 'constructor', 'prototype', '__row'].includes(key))
    throw new Error('表格字段标识不正确')
  const width = typeof raw.width === 'number' ? raw.width : textId(raw.width)
  return {
    ...parseTableDisplay(raw),
    key,
    title: textId(raw.title ?? raw.label ?? key).slice(0, 120),
    ...(width
      ? { width: /^\d+(\.\d+)?$/.test(String(width)) ? Number(width) : String(width) }
      : {}),
    align: raw.align === 'left' || raw.align === 'right' ? raw.align : 'center',
  }
}
export function parseTableCells(raw: unknown, widget: WidgetConfig): TableCell[] {
  if (raw === undefined) return []
  if (!Array.isArray(raw) || raw.length > 15000) throw new Error('单元格配置格式不正确')
  const seen = new Set<string>()
  return raw.filter(isRecord).map((cell) => {
    const row = Number(cell.row),
      key = textId(cell.key)
    if (
      !Number.isInteger(row) ||
      row < 0 ||
      row >= widget.rows.length ||
      !widget.columns.some((c) => c.key === key)
    )
      throw new Error('单元格配置引用了不存在的行或列')
    const id = JSON.stringify([row, key])
    if (seen.has(id)) throw new Error('单元格配置不能重复')
    seen.add(id)
    return {
      ...parseTableDisplay(cell),
      row,
      key,
      ...(cell.binding ? { binding: parseBinding(cell.binding) } : {}),
      ...(cell.static === true ? { static: true } : {}),
    }
  })
}
export function tableCell(widget: WidgetConfig, row: number, key: string) {
  return widget.tableCells?.find((cell) => cell.row === row && cell.key === key)
}
export function tableBinding(
  widget: WidgetConfig,
  row: number,
  key: string,
): PointBinding | undefined {
  const cell = tableCell(widget, row, key)
  if (cell?.static) return
  if (cell?.binding) return cell.binding
  const raw = widget.rows[row]?.[key]
  if (!widget.tablePointMode || raw == null || raw === '') return
  return { pointId: String(raw), source: 'mqtt', mode: 'value', suffix: '', access: 'readonly' }
}
export function effectiveTableDisplay(
  widget: WidgetConfig,
  row: number,
  column: TableColumn,
): TableDisplay {
  return { ...column, ...tableCell(widget, row, column.key) }
}
export function matchesTableValue(value: PointValue, mapping: TableMapping) {
  if (value == null || !mapping.value.trim()) return false
  const equal =
    value != null &&
    (String(value) === mapping.value ||
      (Number.isFinite(Number(value)) &&
        Number.isFinite(Number(mapping.value)) &&
        Number(value) === Number(mapping.value)))
  const a = Number(value),
    b = Number(mapping.value)
  switch (mapping.operator || '=') {
    case '=':
      return equal
    case '!=':
      return !equal
    case '>':
      return a > b
    case '>=':
      return a >= b
    case '<':
      return a < b
    case '<=':
      return a <= b
  }
}
export function tableDisplay(
  value: PointValue | undefined,
  config: TableDisplay,
  urls: Record<string, string> = {},
) {
  if (value == null || value === '') return { text: '' }
  const direct = imageUrl(value)
  if (direct) return { image: direct }
  const match = config.imageMappings?.find((m) => matchesTableValue(value, m))
  if (config.cellType === 'image' && match) {
    const url = imageUrl(urls[match.ossId || ''] || match.imageUrl)
    if (url) return { image: url }
  }
  if (config.cellType !== 'image' && match?.label) return { text: match.label }
  let scaled: PointValue
  try {
    scaled = scaleValue(value, config.computeSign, config.scalingFactor)
  } catch {
    scaled = value
  }
  let text = String(scaled ?? '')
  if (config.decimalPlaces != null && Number.isFinite(Number(scaled)))
    text = Number(scaled).toFixed(config.decimalPlaces)
  const format = config.displayFormat || ''
  return { text: format.includes('*') ? format.split('*').join(text) : text + format }
}
export function importTableData(widget: WidgetConfig, response: unknown): Partial<WidgetConfig> {
  let raw = response
  if (isRecord(raw) && 'code' in raw) raw = raw.data
  const rows = Array.isArray(raw)
    ? raw
    : isRecord(raw) && Array.isArray(raw.data)
    ? raw.data
    : isRecord(raw) && Array.isArray(raw.rows)
    ? raw.rows
    : undefined
  if (!rows?.length || !rows.every(isRecord)) throw new Error('接口未返回有效表格行数据')
  let headers =
    isRecord(raw) && Array.isArray(raw.header)
      ? raw.header
      : isRecord(raw) && Array.isArray(raw.columns)
      ? raw.columns
      : Object.keys(rows[0]!).map((key) => ({ key, title: key }))
  headers = headers.filter(isRecord).filter((header) => textId(header.key ?? header.prop))
  if (!headers.length) headers = Object.keys(rows[0]!).map((key) => ({ key, title: key }))
  const columns = headers.filter(isRecord).map((header) => {
    const key = textId(header.key ?? header.prop)
    return parseTableColumn({
      ...widget.columns.find((c) => c.key === key),
      ...header,
      key,
      title: header.title ?? header.label ?? key,
    })
  })
  if (!columns.length) throw new Error('无法解析表格列')
  const tableCells = (widget.tableCells || [])
    .filter((c) => c.row < rows.length && columns.some((col) => col.key === c.key))
    .map((c) => {
      const value = rows[c.row]?.[c.key]
      return {
        ...c,
        ...(c.binding
          ? {
              binding:
                value != null && value !== ''
                  ? {
                      ...c.binding,
                      pointId: String(value),
                      source: 'mqtt' as const,
                      ...(c.binding.pointId !== String(value)
                        ? {
                            name: undefined,
                            gatewayId: undefined,
                            pointNum: undefined,
                            deviceId: undefined,
                            deviceName: undefined,
                          }
                        : {}),
                    }
                  : undefined,
            }
          : {}),
      }
    })
  return {
    rows: rows.map((r) =>
      Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v == null ? '' : v])),
    ) as WidgetConfig['rows'],
    columns,
    tablePointMode: true,
    tableCells,
  }
}
