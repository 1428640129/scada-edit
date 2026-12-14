import { LockState, type Meta2d, type Pen } from '@meta2d/core'

const arrows = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'])
const keyboardControls = [
  'input', 'textarea', 'select', '[contenteditable]:not([contenteditable="false"])',
  '[role="textbox"]', '[role="combobox"]', '[role="listbox"]', '[role="slider"]',
  '[role="spinbutton"]', '[role="tablist"]', '[role="menu"]', '[role="dialog"]',
  '[role="tab"]', '[aria-modal="true"]', '[data-meta2d-ignore]',
  '.inspector', '.n-base-selection',
].join(',')

export function installCanvasKeyboard(editor: Meta2d, element: HTMLElement, canEdit: () => boolean) {
  const scope = element.closest('.studio-shell') ?? element
  function locked(pen: Pen) {
    const seen = new Set<string>()
    let current: Pen | undefined = pen
    while (current) {
      if (current.locked !== undefined && current.locked !== LockState.None) return true
      if (!current.parentId || seen.has(current.parentId)) break
      seen.add(current.parentId)
      current = editor.store.pens[current.parentId]
    }
    return false
  }
  function keydown(event: KeyboardEvent) {
    if (!arrows.has(event.key) || event.defaultPrevented || event.isComposing || event.altKey || !canEdit()) return
    const active = editor.store.active
    if (!active?.length || !(event.target instanceof Element)) return
    const target = event.target
    if (target.closest(keyboardControls)) return
    if (target !== document.body && !scope.contains(target)) return
    // A locked container also locks its descendants, including layer selections.
    if (active.some(locked)) {
      event.preventDefault()
      event.stopImmediatePropagation()
      return
    }
    event.preventDefault()
    // The engine already handles canvas keys. Only forward keys when focus has
    // moved to a toolbar or other non-editable part of this editor.
    if (editor.canvas.externalElements.contains(target)) return
    event.stopImmediatePropagation()
    editor.canvas.externalElements.focus({ preventScroll: true })
    editor.canvas.onkeydown(event)
  }
  window.addEventListener('keydown', keydown, true)
  return () => window.removeEventListener('keydown', keydown, true)
}
