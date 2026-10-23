import { legacyChartWidget } from './legacy-chart'
import { LockState, type Meta2dData } from '@meta2d/core'
import { isRasterDataUrl } from './assets'
import { blankData } from './demo'
import { imageSource } from './materials'
import { normalizeSettings, type PageSettings } from './page-settings'
import { backendId } from './project-context'
import { createWidget, parseWidget } from './widgets'
import { legacyTableWidget } from './legacy-table'
import { isRecord } from './point-protocol'
import { uid, type PointBinding, type StudioPen } from './types'

interface LegacyConversion {
  data: Meta2dData
  settings: PageSettings
}

type MappingOperator = NonNullable<PointBinding['mappings']>[number]['operator']

const cssColor = (value: unknown, fallback = '') =>
  typeof value === 'string' &&
  (/^#[\da-f]{3,8}$/i.test(value.trim()) || value.trim() === 'transparent')
    ? value.trim()
    : fallback

const textValue = (value: unknown, fallback = '') =>
  typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean'
    ? String(value)
    : fallback

const finite = (value: unknown, fallback: number, min = -100000, max = 100000) => {
  const num = Number(value)
  return Number.isFinite(num) ? Math.min(max, Math.max(min, num)) : fallback
}

function legacyProp(raw: Record<string, unknown>, key: string) {
  const props = isRecord(raw.props) ? raw.props : {}
  const value = props[key]
  return isRecord(value) && Object.hasOwn(value, 'val') ? value.val : value
}

function legacyBounds(raw: Record<string, unknown>) {
  const binfo = isRecord(raw.binfo) ? raw.binfo : {}
  return {
    x: finite(binfo.left, 0),
    y: finite(binfo.top, 0),
    width: Math.max(1, finite(binfo.width, 180, 1, 20000)),
    height: Math.max(1, finite(binfo.height, 80, 1, 20000)),
    rotate: finite(binfo.angle, 0, -3600, 3600),
  }
}

function uniqueId(raw: Record<string, unknown>, seen: Set<string>) {
  const base = backendId(raw.id, true) || uid()
  if (!seen.has(base)) {
    seen.add(base)
    return base
  }
  for (let index = 2; index < 1000; index++) {
    const id = base + '-' + index
    if (!seen.has(id)) {
      seen.add(id)
      return id
    }
  }
  const id = uid()
  seen.add(id)
  return id
}

function basePen(raw: Record<string, unknown>, seen: Set<string>): StudioPen {
  const bounds = legacyBounds(raw)
  const title = textValue(raw.title, '旧版组件')
  return {
    id: uniqueId(raw, seen),
    name: 'rectangle',
    label: title,
    text: '',
    ...bounds,
    visible: raw.hide === true ? false : undefined,
    locked: raw.lock === true ? LockState.DisableMove : undefined,
    globalAlpha: finite(raw.opacity, 1, 0, 1),
    flipX: legacyProp(raw, 'flipHorizontal') === true,
    flipY: legacyProp(raw, 'flipVertical') === true,
    background: 'transparent',
    color: '#94a3b8',
    lineWidth: 1,
  }
}

function firstLegacyImage(raw: Record<string, unknown>) {
  const data = legacyProp(raw, 'data')
  const list = Array.isArray(data) ? data.filter(isRecord) : []
  const index = Math.max(
    0,
    Math.floor(finite(legacyProp(raw, 'modelValue'), 0, 0, list.length - 1)),
  )
  return list[index] ?? list[0]
}

function imageUrl(raw: Record<string, unknown>) {
  const image = firstLegacyImage(raw)
  for (const value of [raw.src, image?.src, raw.thumbnail, image?.thumbnail]) {
    const source = imageSource(value)
    if (source) return source
  }
  return ''
}

function resourceRef(raw: Record<string, unknown>) {
  const image = firstLegacyImage(raw)
  const resourceId = backendId(raw.tag ?? image?.resourceId ?? raw.id, true)
  const ossId = backendId(raw.ossId ?? image?.ossId, true)
  if (!resourceId && !ossId) return undefined
  return { resourceId: resourceId || ossId, ossId: ossId || undefined }
}

function legacyBinding(raw: Record<string, unknown>): PointBinding | undefined {
  const binds = Array.isArray(raw.binds) ? raw.binds.filter(isRecord) : []
  const bind = binds.find((row) => textValue(row.bind_point_id || row.pointId))
  if (!bind) return undefined
  const mappings = Array.isArray(bind.bind_mapping)
    ? bind.bind_mapping.filter(isRecord).map((row) => ({
        operator: ['=', '!=', '>', '>=', '<', '<='].includes(String(row.operator))
          ? (String(row.operator) as MappingOperator)
          : '=',
        value: textValue(row.source && isRecord(row.source) ? row.source.val : row.value),
        text: textValue(row.target ?? row.text),
        color: cssColor(row.color, '#218367'),
      }))
    : undefined
  const binding: PointBinding = {
    pointId: textValue(bind.bind_point_id || bind.pointId),
    mode: mappings?.length ? 'status' : 'value',
    suffix: '',
    name: textValue(bind.bind_name || bind.pointName),
    gatewayId: textValue(bind.bind_gateway_id || bind.gatewayId),
    access: 'readonly',
  }
  if (mappings?.length) binding.mappings = mappings
  return binding
}

function textFromLegacy(raw: Record<string, unknown>) {
  for (const key of ['text', 'label', 'value', 'modelValue', 'title']) {
    const value = legacyProp(raw, key) ?? raw[key]
    const text = textValue(value)
    if (text) return text
  }
  return ''
}

function convertLegacyItem(raw: Record<string, unknown>, seen: Set<string>): StudioPen | undefined {
  const type = textValue(raw.type)
  const pen = basePen(raw, seen)
  if (raw.tag === 'sys-media-vue' || type === 'sys-media-vue') {
    const widget = parseWidget({
      ...createWidget('video', textValue(raw.title, '监控视频')),
      video: {
        source: textValue(legacyProp(raw, 'videoSrc')),
        protocol: 'auto',
        retryCount: Math.round(finite(legacyProp(raw, 'retryCount'), 3, 0, 10)),
        retryDelay: Math.round(
          finite(Number(legacyProp(raw, 'delayTime') ?? 3000) / 1000, 3, 1, 30),
        ),
      },
    })
    return { ...pen, name: 'studioWidget', lineWidth: 0, disableInput: true, widget }
  }
  const chart = legacyChartWidget(raw)
  if (chart) return { ...pen, name: 'studioWidget', lineWidth: 0, disableInput: true, widget: chart }
  const widget = legacyTableWidget(raw)
  if (widget) return { ...pen, name: 'studioWidget', lineWidth: 0, disableInput: true, widget }
  const binding = legacyBinding(raw)
  if (binding) pen.binding = binding

  if (type === 'img') {
    const image = imageUrl(raw)
    if (!image) return undefined
    pen.image = image
    pen.imageRatio = legacyProp(raw, 'use_proportional_scaling') !== false
    pen.lineWidth = 0
    pen.studioResource = resourceRef(raw)
    if (pen.studioResource) pen.crossOrigin = 'undefined'
    return pen
  }

  if (type === 'sys-line') {
    return {
      ...pen,
      name: 'line',
      type: 1,
      lineName: 'line',
      background: undefined,
      color: cssColor(legacyProp(raw, 'color') ?? legacyProp(raw, 'stroke'), '#7890af'),
      lineWidth: finite(
        legacyProp(raw, 'stroke-width') ??
          legacyProp(raw, 'strokeWidth') ??
          legacyProp(raw, 'lineWidth'),
        2,
        1,
        100,
      ),
      anchors: [
        { id: '0', x: 0, y: 0 },
        { id: '1', x: 1, y: 0 },
      ],
    }
  }

  const text = textFromLegacy(raw)
  if (type === 'svg' || type === 'custom-svg' || type === 'group') {
    return {
      ...pen,
      text,
      background: cssColor(legacyProp(raw, 'fill') ?? legacyProp(raw, 'background'), 'transparent'),
      color: cssColor(legacyProp(raw, 'stroke') ?? legacyProp(raw, 'color'), '#7890af'),
      lineWidth: finite(legacyProp(raw, 'stroke-width') ?? legacyProp(raw, 'lineWidth'), 1, 0, 100),
    }
  }

  if (text) {
    return {
      ...pen,
      name: 'text',
      text,
      background: undefined,
      color: cssColor(legacyProp(raw, 'color'), '#334155'),
      textColor: cssColor(legacyProp(raw, 'textColor') ?? legacyProp(raw, 'color'), '#334155'),
      fontSize: finite(legacyProp(raw, 'fontSize') ?? legacyProp(raw, 'font-size'), 16, 8, 200),
      textAlign: 'center',
      textBaseline: 'middle',
    }
  }

  return {
    ...pen,
    text: textValue(raw.title, '旧版组件'),
    background: 'rgba(148, 163, 184, 0.12)',
    color: '#94a3b8',
    textColor: '#64748b',
    fontSize: 14,
  }
}

function flattenLegacyItems(items: unknown[], result: Record<string, unknown>[] = []) {
  for (const item of items) {
    if (!isRecord(item)) continue
    result.push(item)
    if (Array.isArray(item.children)) flattenLegacyItems(item.children, result)
  }
  return result
}

export function legacyPageToMeta2d(raw: Record<string, unknown>): LegacyConversion | undefined {
  if (!Array.isArray(raw.json) || !isRecord(raw.canvasCfg)) return undefined
  const cfg = raw.canvasCfg
  const grid = isRecord(raw.gridCfg) ? raw.gridCfg : {}
  const data = {
    ...blankData(),
    width: finite(cfg.width, 1920, 320, 7680),
    height: finite(cfg.height, 1080, 240, 4320),
    scale: 1,
    background: cssColor(cfg.color, '#ffffff'),
    grid: grid.enabled === true,
    gridSize: finite(grid.size, 20, 5, 100),
  }
  const backgroundImage = typeof cfg.img === 'string' && isRasterDataUrl(cfg.img) ? cfg.img : ''
  if (backgroundImage) data.bkImage = backgroundImage
  const seen = new Set<string>()
  data.pens = flattenLegacyItems(raw.json)
    .map((item) => convertLegacyItem(item, seen))
    .filter((pen): pen is StudioPen => !!pen)
  return { data, settings: normalizeSettings({ width: data.width, height: data.height }, data) }
}
