import type { ModelKind } from './model-catalog'

export interface LibraryDragPreview {
  kind: 'asset' | 'material' | 'model' | 'symbol'
  label: string
  src?: string
  symbolKey?: string
  fallback?: string
  modelKind?: ModelKind
  modelColor?: string
  width?: number
  height?: number
}

let current: LibraryDragPreview | undefined

export function setLibraryDragPreview(value: LibraryDragPreview) {
  current = value
}

export function getLibraryDragPreview() {
  return current
}

export function clearLibraryDragPreview() {
  current = undefined
}

export function setLibraryDragImage(event: DragEvent) {
  if (!event.dataTransfer) return
  const ghost = document.createElement('div')
  ghost.setAttribute('aria-hidden', 'true')
  Object.assign(ghost.style, {
    background: 'transparent',
    height: '1px',
    left: '-10000px',
    margin: '0',
    opacity: '0',
    pointerEvents: 'none',
    position: 'fixed',
    top: '-10000px',
    transform: 'none',
    width: '1px',
    zIndex: '2147483647',
  })
  document.body.append(ghost)
  event.dataTransfer.setDragImage(ghost, 0, 0)
  window.setTimeout(() => ghost.remove(), 0)
}
