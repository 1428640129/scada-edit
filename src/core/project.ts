import { imageSource, parseMaterialReference } from './materials'
import { validateLayerPens } from './layer-tree'
import { backendId } from './project-context'
import type { Meta2dData } from '@meta2d/core'
import type { StudioProject, StudioPen } from './types'
import { normalizeSettings } from './page-settings'
import { isRasterDataUrl, type ImageAsset } from './assets'
import { parseWidget } from './widgets'
import { parseBinding } from './point-protocol'
import { parseAnimation, parseEvents } from './behaviors'
import { deviceSymbols } from './devices'
import { findSceneBackground, sceneBackgroundSource } from './scene-background-catalog'
import { migrateLegacyChillerBackground, migrateLegacySoftwareParkBackground } from './scene-background-migration'
import { upgradeBasicAhuScene } from './ahu-scene'
import { upgradeBasicSoftwarePark } from './software-park-scene'

export const STORAGE_KEY = 'xutu-studio.project.v1'
const allowedShapes = new Set([
  'combine',
  'rectangle',
  'circle',
  'diamond',
  'text',
  'line',
  'studioPump',
  'studioValve',
  'studioTank',
  'studioWidget',
  ...deviceSymbols.map((symbol) => symbol.pen.name!),
])
const penFields = new Set([
  'id',
  'parentId',
  'children',
  'name',
  'label',
  'type',
  'x',
  'y',
  'width',
  'height',
  'rotate',
  'text',
  'fontSize',
  'fontFamily',
  'fontWeight',
  'textAlign',
  'textBaseline',
  'textColor',
  'textWidth',
  'textHeight',
  'textLeft',
  'textTop',
  'textAutoAdjust',
  'color',
  'background',
  'image',
  'imageRatio',
  'lineWidth',
  'lineDash',
  'borderRadius',
  'globalAlpha',
  'opacity',
  'visible',
  'locked',
  'flipX',
  'flipY',
  'lineName',
  'fromArrow',
  'toArrow',
  'fromArrowSize',
  'toArrowSize',
  'close',
  'anchors',
  'connectedLines',
  'binding',
  'studioResource',
  'studioAnimation',
  'studioEvents',
  'studioBackground',
  'studioLight',
  'widget',
  'disableInput',
  'paddingLeft',
  'paddingRight',
  'paddingTop',
  'paddingBottom',
  'lineHeight',
  'whiteSpace',
])
const pointFields = new Set([
  'id',
  'penId',
  'x',
  'y',
  'connectTo',
  'anchorId',
  'prev',
  'next',
  'mode',
  'prevNextType',
])
const isObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v)
function pick(value: Record<string, unknown>, fields: Set<string>) {
  return Object.fromEntries(Object.entries(value).filter(([key]) => fields.has(key)))
}
function anchor(value: unknown, depth = 0): Record<string, unknown> {
  if (!isObject(value) || depth > 2) throw new Error('连线锚点格式不正确')
  const result = pick(value, pointFields)
  for (const key of ['prev', 'next']) if (result[key]) result[key] = anchor(result[key], depth + 1)
  return result
}

// 只接收本编辑器支持的图形与声明式点位绑定；连接凭据不存入项目。
export function parseProject(json: string): StudioProject {
  const source: unknown = JSON.parse(json)
  if (
    !isObject(source) ||
    source.schema !== 'xutu-studio' ||
    source.version !== 1 ||
    !Array.isArray(source.pages) ||
    !source.pages.length ||
    source.pages.length > 100 ||
    typeof source.name !== 'string'
  ) {
    throw new Error('请选择本编辑器导出的项目 JSON 文件（版本 1）')
  }
  const pageIds = new Set<string>()
  const pages = source.pages.map((page) => {
    if (
      !isObject(page) ||
      typeof page.id !== 'string' ||
      pageIds.has(page.id) ||
      typeof page.name !== 'string' ||
      !isObject(page.data) ||
      !Array.isArray(page.data.pens) ||
      page.data.pens.length > 5000
    )
      throw new Error('画布数据格式不正确')
    pageIds.add(page.id)
    const penIds = new Set<string>()
    const pens = page.data.pens.map((item) => {
      if (
        !isObject(item) ||
        typeof item.name !== 'string' ||
        !allowedShapes.has(item.name) ||
        typeof item.id !== 'string' ||
        penIds.has(item.id)
      )
        throw new Error('图形类型不支持，或图形 ID 重复')
      penIds.add(item.id)
      for (const key of ['x', 'y', 'width', 'height', 'rotate', 'fontSize', 'lineWidth']) {
        if (
          item[key] !== undefined &&
          (typeof item[key] !== 'number' || !Number.isFinite(item[key]))
        )
          throw new Error('图形尺寸必须是有限数字')
      }
      const pen = pick(item, penFields)
      if (pen.name === 'studioWidget') {
        pen.widget = parseWidget(pen.widget)
        pen.disableInput = true
        pen.text = ''
      } else delete pen.widget
      if (pen.studioResource) pen.studioResource = parseMaterialReference(pen.studioResource)
      migrateLegacyChillerBackground(pen)
      migrateLegacySoftwareParkBackground(pen)
      if (pen.studioBackground !== undefined) {
        const scene = findSceneBackground(pen.studioBackground)
        if (!scene) throw new Error('场景底图类型不支持')
        // Keep projects portable between editor and publish origins without embedding ten large images.
        pen.image = sceneBackgroundSource(scene)
      } else if (pen.image) {
        const source = imageSource(pen.image)
        if (!source) throw new Error('图片素材格式不支持')
        pen.image = source
        if (pen.studioResource) pen.crossOrigin = 'undefined'
      }
      if (Array.isArray(pen.anchors)) pen.anchors = pen.anchors.map((a) => anchor(a))
      if (pen.studioLight !== undefined && (typeof pen.studioLight !== 'string' || !['windows', 'landscape'].includes(pen.studioLight) || !pen.image || pen.type))
        throw new Error('灯光图层配置不支持')
      if (Array.isArray(pen.connectedLines))
        pen.connectedLines = pen.connectedLines
          .filter(isObject)
          .map((a) => pick(a, new Set(['lineId', 'lineAnchor', 'anchor'])))
      if (pen.binding) pen.binding = parseBinding(pen.binding)
      if (pen.studioAnimation) pen.studioAnimation = parseAnimation(pen.studioAnimation)
      if (pen.studioEvents) pen.studioEvents = parseEvents(pen.studioEvents)
      return pen as StudioPen
    })
    upgradeBasicAhuScene(pens)
    upgradeBasicSoftwarePark(pens)
    const orderedPens = validateLayerPens(pens)
    const data = pick(
      page.data,
      new Set([
        'x',
        'y',
        'scale',
        'origin',
        'background',
        'grid',
        'gridSize',
        'gridColor',
        'color',
        'fontFamily',
        'width',
        'height',
        'bkImage',
        'rule',
        'ruleColor',
        'gridScope',
      ]),
    )
    if (data.bkImage && !isRasterDataUrl(data.bkImage)) throw new Error('背景图片格式不支持')
    const settings = normalizeSettings(page.settings, { ...data, pens })
    return {
      settings,
      projectPageId: backendId(page.projectPageId, true) || undefined,
      localDraft: page.localDraft === true,
      remote: isObject(page.remote)
        ? {
            parentId: backendId(page.remote.parentId, true) || undefined,
            orderNum:
              typeof page.remote.orderNum === 'number' && Number.isFinite(page.remote.orderNum)
                ? page.remote.orderNum
                : undefined,
            remark: typeof page.remote.remark === 'string' ? page.remote.remark : '',
            deployStatus: page.remote.deployStatus === '1' ? '1' : '0',
            publishedAt:
              typeof page.remote.publishedAt === 'string' ? page.remote.publishedAt : undefined,
            unavailable:
              typeof page.remote.unavailable === 'string' ? page.remote.unavailable : undefined,
            creationPending: page.remote.creationPending === true,
          }
        : undefined,
      id: page.id,
      name: page.name,
      data: {
        x: 0,
        y: 0,
        scale: 1,
        origin: { x: 0, y: 0 },
        center: { x: 0, y: 0 },
        ...data,
        width: settings.width,
        height: settings.height,
        pens: orderedPens,
        locked: 0,
      } as Meta2dData,
    }
  })
  const backendPages = pages.map((page) => page.projectPageId).filter(Boolean)
  if (new Set(backendPages).size !== backendPages.length) throw new Error('页面 ID 不能重复')
  if (backendPages.length && !backendId(source.projectId, true))
    throw new Error('带页面 ID 的项目必须保留 projectId')
  const assets: ImageAsset[] = []
  if (Array.isArray(source.assets)) {
    for (const asset of source.assets) {
      if (
        !isObject(asset) ||
        typeof asset.id !== 'string' ||
        typeof asset.name !== 'string' ||
        !isRasterDataUrl(asset.dataUrl) ||
        typeof asset.width !== 'number' ||
        typeof asset.height !== 'number' ||
        !Number.isFinite(asset.width) ||
        !Number.isFinite(asset.height) ||
        asset.width <= 0 ||
        asset.height <= 0
      )
        throw new Error('素材数据格式不正确')
      assets.push({
        id: asset.id,
        name: asset.name,
        dataUrl: asset.dataUrl,
        width: asset.width,
        height: asset.height,
      })
    }
  }
  return {
    assets,
    projectId: backendId(source.projectId, true) || undefined,
    defaultProjectPageId: backendId(source.defaultProjectPageId, true) || undefined,
    schema: 'xutu-studio',
    version: 1,
    id: String(source.id ?? 'imported'),
    name: source.name,
    activePageId: pages.some((p) => p.id === source.activePageId)
      ? String(source.activePageId)
      : pages[0]!.id,
    pages,
    savedAt: typeof source.savedAt === 'string' ? source.savedAt : undefined,
  }
}

export function downloadProject(project: StudioProject) {
  const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${project.name || '组态项目'}.json`
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
