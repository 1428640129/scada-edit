import { deepClone, EditType, type Meta2d, type Rect, type EditAction } from '@meta2d/core'
import { uid, type StudioPen } from './types'
import { canMoveLayer, canReorderLayer, orderLayerPens, type LayerMove } from './layer-tree'

type LayerHistory = EditAction & { studioLayers?: boolean }
type Geometry = { x: number; y: number; width: number; height: number; rotate: number }
function geometry(editor: Meta2d) {
  return new Map(
    (editor.store.data.pens as StudioPen[]).map((pen) => {
      const rect = pen.calculative!.worldRect!
      return [
        pen.id!,
        {
          x: rect.x!,
          y: rect.y!,
          width: rect.width!,
          height: rect.height!,
          rotate: rect.rotate || 0,
        },
      ]
    }),
  )
}
function historyPens(editor: Meta2d) {
  return deepClone(editor.store.data.pens, true).map((pen, index) => {
    pen.calculative ??= {} as NonNullable<StudioPen['calculative']>
    pen.calculative.layer = index
    return pen
  })
}
export function relativeLayerRect(rect: Geometry, parent?: StudioPen, parentRect?: Geometry) {
  if (!parent || !parentRect) return { ...rect }
  const width = rect.width / parentRect.width,
    height = rect.height / parentRect.height
  const x = (rect.x - parentRect.x) / parentRect.width
  const y = (rect.y - parentRect.y) / parentRect.height
  return {
    x: parent.flipX ? 1 - x - width : x,
    y: parent.flipY ? 1 - y - height : y,
    width,
    height,
    rotate: rect.rotate - parentRect.rotate,
  }
}
function finish(
  editor: Meta2d,
  before: StudioPen[],
  world: Map<string, Geometry>,
  active: string[],
  fitGroups = true,
) {
  const ordered = orderLayerPens(editor.store.data.pens as StudioPen[])
  editor.store.data.pens = ordered
  // Refit group bounds without changing any child's position on the canvas.
  if (fitGroups)
    for (const pen of [...ordered].reverse()) {
      if (pen.name !== 'combine' || !pen.children?.length) continue
      const children = pen.children.map((id) => world.get(id)!)
      const x = Math.min(...children.map((rect) => rect.x)),
        y = Math.min(...children.map((rect) => rect.y))
      const right = Math.max(...children.map((rect) => rect.x + rect.width))
      const bottom = Math.max(...children.map((rect) => rect.y + rect.height))
      world.set(pen.id!, {
        x,
        y,
        width: Math.max(1, right - x),
        height: Math.max(1, bottom - y),
        rotate: world.get(pen.id!)?.rotate || 0,
      })
    }
  editor.inactive()
  for (const pen of ordered) {
    const parent = pen.parentId ? editor.store.pens[pen.parentId] : undefined
    Object.assign(
      pen,
      relativeLayerRect(world.get(pen.id!)!, parent, parent && world.get(parent.id!)),
    )
  }
  for (const pen of ordered) if (!pen.parentId) editor.canvas.updatePenRect(pen)
  editor.initImageCanvas(ordered)
  editor.initTemplateCanvas(ordered)
  editor.active(active.map((id) => editor.store.pens[id]).filter(Boolean))
  const action: LayerHistory = {
    type: EditType.Replace,
    initPens: before,
    pens: historyPens(editor),
    studioLayers: true,
  }
  editor.pushHistory(action)
  editor.render()
}
// Native Replace restores objects, but its reverse insertion loses paint order.
export function restoreLayerHistory(editor: Meta2d, action: LayerHistory, undo: boolean) {
  if (!action.studioLayers) return
  const snapshot = (undo ? action.initPens : action.pens) ?? []
  editor.store.data.pens = snapshot.map((pen) => editor.store.pens[pen.id!]).filter(Boolean)
  for (const pen of editor.store.data.pens) if (!pen.parentId) editor.canvas.updatePenRect(pen)
  editor.initImageCanvas(editor.store.data.pens)
  editor.initTemplateCanvas(editor.store.data.pens)
  editor.active(
    snapshot
      .filter((pen) => pen.calculative?.active)
      .map((pen) => editor.store.pens[pen.id!])
      .filter(Boolean),
  )
  editor.render()
}
function unlocked(editor: Meta2d, pen: StudioPen) {
  let current: StudioPen | undefined = pen
  while (current) {
    if (current.locked) return false
    current = current.parentId ? editor.store.pens[current.parentId] : undefined
  }
  return true
}
export function deleteLayerSelection(editor: Meta2d, pens: StudioPen[]) {
  if (editor.store.data.locked) return
  const candidates = pens.filter((pen) => unlocked(editor, pen))
  const ids = new Set(candidates.map((pen) => pen.id!))
  const roots = candidates.filter((pen) => !hasSelectedAncestor(pen, ids, editor))
  if (!roots.length) return
  const before = historyPens(editor),
    world = geometry(editor)
  // Use native deletion for connection cleanup, then record the entire hierarchy atomically.
  editor.deleteSync(roots, false, false)
  finish(editor, before, world, [])
}
function descendants(pens: StudioPen[], ids: Set<string>) {
  let changed = true
  while (changed) {
    changed = false
    for (const pen of pens)
      if (pen.parentId && ids.has(pen.parentId) && !ids.has(pen.id!)) {
        ids.add(pen.id!)
        changed = true
      }
  }
  return ids
}
export function moveLayer(editor: Meta2d, move: LayerMove) {
  const pens = editor.store.data.pens as StudioPen[]
  if (editor.store.data.locked || !canMoveLayer(pens, move)) return false
  const source = editor.store.pens[move.sourceId] as StudioPen
  const target = move.targetId ? editor.store.pens[move.targetId] : undefined
  const parentId =
    move.placement === 'root'
      ? undefined
      : move.placement === 'inside'
      ? target!.id
      : target!.parentId
  const before = historyPens(editor),
    world = geometry(editor)
  const sourceIds = descendants(pens, new Set([source.id!]))
  const moving = pens.filter((pen) => sourceIds.has(pen.id!))
  const remaining = pens.filter((pen) => !sourceIds.has(pen.id!))
  let index = remaining.length
  if (target) {
    const targetIds = descendants(remaining, new Set([target.id!]))
    index =
      move.placement === 'after'
        ? remaining.indexOf(target)
        : Math.max(...remaining.map((pen, i) => (targetIds.has(pen.id!) ? i : -1))) + 1
  }
  const previousParent = source.parentId
  source.parentId = parentId
  remaining.splice(index, 0, ...moving)
  editor.store.data.pens = remaining
  if (previousParent === parentId && pens.every((pen, i) => pen === remaining[i])) return false
  finish(editor, before, world, [source.id!], previousParent !== parentId)
  return true
}
export function createLayerGroup(editor: Meta2d) {
  if (editor.store.data.locked) return
  const pens = editor.store.data.pens as StudioPen[]
  const selected = new Set(
    (editor.store.active ?? []).filter((pen) => unlocked(editor, pen)).map((pen) => pen.id!),
  )
  const roots = pens.filter(
    (pen) => selected.has(pen.id!) && !hasSelectedAncestor(pen, selected, editor),
  )
  const before = historyPens(editor),
    world = geometry(editor)
  const scale = editor.store.data.scale || 1,
    data = editor.store.data
  const bounds = editor.canvas.externalElements.getBoundingClientRect()
  const id = uid()
  const parentId =
    roots.length && roots.every((pen) => pen.parentId === roots[0]!.parentId)
      ? roots[0]!.parentId
      : undefined
  const rect = {
    x: bounds.width / 2 - (data.x || 0) - 160 * scale,
    y: bounds.height / 2 - (data.y || 0) - 100 * scale,
    width: 320 * scale,
    height: 200 * scale,
    rotate: 0,
  }
  const group: StudioPen = {
    id,
    name: 'combine',
    label: '分组',
    ...rect,
    children: [],
    parentId,
    color: '#00000000',
    background: '',
    lineWidth: 0,
    disableInput: true,
  }
  for (const root of roots) {
    if (!canMoveLayer([...pens, group], { sourceId: root.id!, targetId: id, placement: 'inside' }))
      throw new Error('图层嵌套不能超过 64 层')
  }
  editor.canvas.makePen(group)
  world.set(id, rect)
  for (const pen of roots) pen.parentId = id
  finish(editor, before, world, [id])
  return id
}
function hasSelectedAncestor(pen: StudioPen, ids: Set<string>, editor: Meta2d) {
  let parent = pen.parentId
  while (parent) {
    if (ids.has(parent)) return true
    parent = editor.store.pens[parent]?.parentId
  }
  return false
}
export function ungroupLayer(editor: Meta2d, id: string) {
  const group = editor.store.pens[id] as StudioPen | undefined
  if (editor.store.data.locked || !group || group.name !== 'combine' || !unlocked(editor, group))
    return false
  const before = historyPens(editor),
    world = geometry(editor)
  const children = (group.children ?? []).map((id) => editor.store.pens[id] as StudioPen)
  for (const child of children) child.parentId = group.parentId
  editor.inactive()
  group.onDestroy?.(group)
  editor.store.data.pens = editor.store.data.pens.filter((pen) => pen.id !== id)
  delete editor.store.pens[id]
  finish(
    editor,
    before,
    world,
    children.map((pen) => pen.id!),
  )
  return true
}
export function duplicateLayerSelection(editor: Meta2d) {
  const pens = editor.store.data.pens as StudioPen[]
  const selected = new Set((editor.store.active ?? []).map((pen) => pen.id!))
  const ids = descendants(pens, new Set(selected))
  const before = historyPens(editor),
    world = geometry(editor)
  const copies = deepClone(pens.filter((pen) => ids.has(pen.id!))) as StudioPen[]
  const mapping = new Map(copies.map((pen) => [pen.id!, uid()]))
  const offset = 20 * (editor.store.data.scale || 1)
  for (const pen of copies) {
    const original = pen.id!
    pen.id = mapping.get(original)!
    pen.parentId = mapping.get(pen.parentId ?? '') ?? pen.parentId
    pen.children = pen.children?.map((id) => mapping.get(id)!).filter(Boolean)
    pen.studioEvents = pen.studioEvents?.map((rule) => ({
      ...rule,
      id: uid(),
      targetId: mapping.get(rule.targetId) ?? rule.targetId,
    }))
    pen.connectedLines = pen.connectedLines
      ?.filter((line) => mapping.has(line.lineId))
      .map((line) => ({ ...line, lineId: mapping.get(line.lineId)! }))
    for (const anchor of pen.anchors ?? []) {
      anchor.penId = pen.id
      if (anchor.connectTo) {
        anchor.connectTo = mapping.get(anchor.connectTo)
        if (!anchor.connectTo) anchor.anchorId = undefined
      }
    }
    const rect = world.get(original)!
    world.set(pen.id!, { ...rect, x: rect.x + offset, y: rect.y + offset })
    editor.canvas.makePen(pen)
  }
  finish(
    editor,
    before,
    world,
    copies
      .filter(
        (pen) =>
          !mapping.has(pen.parentId ?? '') && !copies.some((parent) => parent.id === pen.parentId),
      )
      .map((pen) => pen.id!),
  )
}
export function layerWorldRect(editor: Meta2d, pen: StudioPen): Rect {
  const rect = pen.calculative!.worldRect!,
    { origin, scale = 1 } = editor.store.data
  return {
    x: (rect.x! - origin.x) / scale,
    y: (rect.y! - origin.y) / scale,
    width: rect.width! / scale,
    height: rect.height! / scale,
    rotate: rect.rotate || 0,
  }
}
export function layerPositionPatch(editor: Meta2d, pen: StudioPen, patch: Partial<StudioPen>) {
  if (!pen.parentId) return patch
  const keys = ['x', 'y', 'width', 'height'] as const
  if (!keys.some((key) => patch[key] !== undefined) && patch.rotate === undefined) return patch
  const current = layerWorldRect(editor, pen),
    scale = editor.store.data.scale || 1,
    origin = editor.store.data.origin
  const rect = { ...current, ...patch }
  const world: Geometry = {
    x: origin.x + rect.x! * scale,
    y: origin.y + rect.y! * scale,
    width: rect.width! * scale,
    height: rect.height! * scale,
    rotate: rect.rotate || 0,
  }
  const parent = editor.store.pens[pen.parentId] as StudioPen
  const relative = relativeLayerRect(world, parent, parent.calculative!.worldRect as Geometry)
  return {
    ...patch,
    ...Object.fromEntries(
      keys.filter((key) => patch[key] !== undefined).map((key) => [key, relative[key]]),
    ),
    ...(patch.rotate !== undefined ? { rotate: relative.rotate } : {}),
  }
}

export function reorderLayer(editor: Meta2d, move: LayerMove) {
  const pens = editor.store.data.pens as StudioPen[]
  if (editor.store.data.locked || !canReorderLayer(pens, move)) return false
  const before = historyPens(editor)
  const source = editor.store.pens[move.sourceId]
  const ordered = pens.filter((pen) => pen.id !== move.sourceId)
  const target = ordered.findIndex((pen) => pen.id === move.targetId)
  // UI is front-to-back; the engine paints back-to-front.
  ordered.splice(target + (move.placement === 'before' ? 1 : 0), 0, source)
  if (ordered.every((pen, index) => pen === pens[index])) return false
  editor.store.data.pens = ordered
  for (const pen of ordered)
    if (pen.children)
      pen.children = ordered.filter((child) => child.parentId === pen.id).map((child) => child.id!)
  editor.active([source])
  editor.initImageCanvas(ordered)
  const action: LayerHistory = {
    type: EditType.Replace,
    initPens: before,
    pens: historyPens(editor),
    studioLayers: true,
  }
  editor.pushHistory(action)
  editor.render()
  return true
}
