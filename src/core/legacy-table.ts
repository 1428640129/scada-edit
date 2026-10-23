import { isRecord, textId } from './point-protocol'
import { parseTableColumn, parseTableDisplay, type TableCell } from './table'
import { createWidget, parseWidget } from './widgets'

/** Translate saved table properties and per-cell bindings from the old editor. */
export function legacyTableWidget(raw: Record<string, unknown>) {
  const tag = textId(raw.tag || raw.type)
  if (!['sys-table-vue', 'sys-custom-table-vue', 'sys-diytable-vue'].includes(tag)) return
  const props = isRecord(raw.props) ? raw.props : {}
  const prop = (key: string) => {
    const value = props[key]
    return isRecord(value) && Object.hasOwn(value, 'val') ? value.val : value
  }
  const columns = (Array.isArray(prop('tableRows')) ? (prop('tableRows') as unknown[]) : [])
    .filter(isRecord)
    .map(parseTableColumn)
  const rows = (Array.isArray(prop('tableData')) ? (prop('tableData') as unknown[]) : [])
    .filter(isRecord)
    .map((row) => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, value ?? ''])))
  const cells = new Map<string, TableCell>()
  const binds = Array.isArray(raw.binds) ? raw.binds.filter(isRecord) : []
  for (const bind of binds) {
    const match = /^props\.tableData\.val\[(\d+)\]\.(.+)$/.exec(textId(bind.bind_attr))
    if (!match) continue
    const row = Number(match[1]),
      key = match[2]!
    if (row >= rows.length || !columns.some((column) => column.key === key)) continue
    const pointId = textId(bind.bind_point_id || bind.pointId)
    const display = parseTableDisplay(bind)
    // Old empty mapping arrays meant "inherit the column".
    if (!display.imageMappings?.length) delete display.imageMappings
    if (!display.imageMappings && Array.isArray(bind.bind_mapping) && bind.bind_mapping.length) {
      display.imageMappings = bind.bind_mapping.filter(isRecord).map((mapping) => ({
        value: textId(isRecord(mapping.source) ? mapping.source.val : mapping.value),
        operator: ['=', '!=', '>', '>=', '<', '<='].includes(String(mapping.operator))
          ? (mapping.operator as '=')
          : '=',
        label: textId(mapping.target ?? mapping.text),
      }))
    }
    cells.set(JSON.stringify([row, key]), {
      ...display,
      row,
      key,
      ...(pointId
        ? {
            binding: {
              pointId,
              source: 'mqtt',
              mode: 'value',
              suffix: '',
              access: 'readonly',
              gatewayId: textId(bind.bind_gateway_id || bind.gatewayId),
              pointNum: textId(bind.pointNum),
              name: textId(bind.bind_name || bind.pointName),
            },
          }
        : {}),
    })
    if (pointId) rows[row]![key] = pointId
  }
  // Like the old preview, unbound cells use their original contents as point IDs.
  return parseWidget({
    ...createWidget('table', textId(raw.title) || '表格'),
    columns,
    rows,
    tablePointMode: true,
    tableCells: [...cells.values()],
    pageSize: prop('pageSize') == null ? 10 : Number(prop('pageSize')),
    tablePagination: prop('enablePagination') !== false,
    striped: prop('stripe') !== false,
  })
}
