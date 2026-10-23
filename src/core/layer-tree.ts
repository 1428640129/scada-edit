import type { StudioPen } from './types'

export interface LayerNode {
  id: string
  label: string
  name: string
  parentId?: string
  group: boolean
  children: LayerNode[]
}
export type LayerPlacement = 'before' | 'after' | 'inside' | 'root'
export interface LayerMove {
  sourceId: string
  targetId?: string
  placement: LayerPlacement
}

export function orderLayerPens(pens: StudioPen[]): StudioPen[] {
  const buckets = new Map<string, StudioPen[]>()
  const ids = new Set(pens.map((pen) => pen.id!))
  for (const pen of pens) {
    const key = pen.parentId && ids.has(pen.parentId) ? pen.parentId : ''
    const list = buckets.get(key) ?? []
    list.push(pen)
    buckets.set(key, list)
  }
  const ordered: StudioPen[] = []
  const visit = (parent: string) => {
    for (const pen of buckets.get(parent) ?? []) {
      ordered.push(pen)
      visit(pen.id!)
    }
  }
  visit('')
  if (ordered.length !== pens.length) throw new Error('图层不能放入自己或自己的子图层')
  for (const pen of ordered) {
    const children = buckets.get(pen.id!) ?? []
    pen.children =
      children.length || pen.name === 'combine' ? children.map((child) => child.id!) : undefined
  }
  return ordered
}

export function validateLayerPens(pens: StudioPen[]): StudioPen[] {
  const byId = new Map(pens.map((pen) => [pen.id!, pen]))
  for (const pen of pens) {
    if (pen.parentId !== undefined && (typeof pen.parentId !== 'string' || !pen.parentId))
      throw new Error('父图层格式不正确')
    if (pen.children !== undefined) {
      if (
        !Array.isArray(pen.children) ||
        pen.children.some((id) => typeof id !== 'string') ||
        new Set(pen.children).size !== pen.children.length
      )
        throw new Error('子图层格式不正确')
      for (const id of pen.children) {
        const child = byId.get(id)
        if (!child || (child.parentId && child.parentId !== pen.id))
          throw new Error('子图层关系不一致')
        child.parentId = pen.id
      }
    }
  }
  for (const pen of pens) {
    let current = pen
    const seen = new Set<string>([pen.id!])
    while (current.parentId) {
      const parent = byId.get(current.parentId)
      if (!parent || parent.type || parent.name === 'line')
        throw new Error('父图层不存在或不支持包含子图层')
      if (seen.has(parent.id!)) throw new Error('图层不能放入自己或自己的子图层')
      seen.add(parent.id!)
      if (seen.size > 64) throw new Error('图层嵌套不能超过 64 层')
      if (!(Number(parent.width) > 0) || !(Number(parent.height) > 0))
        throw new Error('父图层尺寸必须大于 0')
      current = parent
    }
  }
  // Parent references and paint order are independent; retain the saved stack.
  return pens
}

export function layerTree(pens: StudioPen[]): LayerNode[] {
  const byId = new Map(
    pens.map((pen) => [
      pen.id!,
      {
        id: pen.id!,
        label: pen.label || pen.text || (pen.name === 'combine' ? '分组' : pen.name) || '图层',
        name: pen.name || '',
        parentId: pen.parentId,
        group: pen.name === 'combine' || !!pen.children?.length,
        children: [] as LayerNode[],
      },
    ]),
  )
  const roots: LayerNode[] = []
  for (const pen of [...pens].reverse()) {
    const node = byId.get(pen.id!)!
    const parent = pen.parentId ? byId.get(pen.parentId) : undefined
    if (parent) parent.children.push(node)
    else roots.push(node)
  }
  return roots
}

export function canMoveLayer(pens: StudioPen[], move: LayerMove): boolean {
  const byId = new Map(pens.map((pen) => [pen.id!, pen]))
  const source = byId.get(move.sourceId)
  const target = move.targetId ? byId.get(move.targetId) : undefined
  if (!source || source.locked || move.sourceId === move.targetId) return false
  if (move.placement !== 'root' && (!target || target.locked)) return false
  if (
    move.placement === 'inside' &&
    target?.name !== 'combine' &&
    target?.widget?.kind !== 'card'
  )
    return false
  let sourceParent = byId.get(source.parentId ?? '')
  while (sourceParent) {
    if (sourceParent.locked) return false
    sourceParent = byId.get(sourceParent.parentId ?? '')
  }
  let parent =
    move.placement === 'root'
      ? undefined
      : move.placement === 'inside'
      ? target
      : byId.get(target?.parentId ?? '')
  let depth = 0
  while (parent) {
    if (parent.id === source.id || parent.locked || ++depth > 63) return false
    parent = byId.get(parent.parentId ?? '')
  }
  // Also protect against moving a group beside one of its descendants.
  let ancestor = target
  while (ancestor) {
    if (ancestor.id === source.id) return false
    ancestor = byId.get(ancestor.parentId ?? '')
  }
  const descendants = (id: string, level: number): number =>
    Math.max(
      level,
      ...pens.filter((pen) => pen.parentId === id).map((pen) => descendants(pen.id!, level + 1)),
    )
  return depth + descendants(source.id!, 1) <= 64
}

export function canReorderLayer(pens: StudioPen[], move: LayerMove) {
  if (!['before', 'after'].includes(move.placement) || move.sourceId === move.targetId) return false
  const source = pens.find((pen) => pen.id === move.sourceId)
  const target = pens.find((pen) => pen.id === move.targetId)
  if (!source || !target || source.locked) return false
  let parentId = source.parentId
  while (parentId) {
    const parent = pens.find((pen) => pen.id === parentId)
    if (parent?.locked) return false
    parentId = parent?.parentId
  }
  return true
}
