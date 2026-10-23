import { isRecord, textId } from './point-protocol'
export interface MenuItem { id: string; label: string; pageId: string; disabled: boolean }
export interface MenuSettings {
  layout: 'horizontal' | 'vertical'
  mode: 'auto' | 'custom'
  showTitle: boolean
  items: MenuItem[]
}
export interface MenuContext {
  currentPageId: string
  pages: { id: string; name: string; projectPageId?: string; unavailable?: boolean }[]
}
export const createMenuSettings = (): MenuSettings => ({ layout: 'horizontal', mode: 'auto', showTitle: false, items: [] })
export function parseMenuSettings(value: unknown): MenuSettings {
  if (value === undefined) return createMenuSettings()
  if (!isRecord(value)) throw new Error('菜单配置格式不正确')
  const result = createMenuSettings()
  result.layout = value.layout === 'vertical' ? 'vertical' : 'horizontal'
  result.mode = value.mode === 'custom' ? 'custom' : 'auto'
  result.showTitle = value.showTitle === true
  if (value.items !== undefined) {
    if (!Array.isArray(value.items) || value.items.length > 100) throw new Error('菜单最多配置100项')
    const ids = new Set<string>()
    result.items = value.items.map((item, i) => {
      if (!isRecord(item)) throw new Error('菜单项格式不正确')
      const id = textId(item.id).slice(0, 100) || 'menu-' + i
      if (ids.has(id)) throw new Error('菜单项标识不能重复')
      ids.add(id)
      return { id, label: textId(item.label).slice(0, 120), pageId: textId(item.pageId).slice(0, 200), disabled: item.disabled === true }
    })
  }
  return result
}
export function menuEntries(settings: MenuSettings, context: MenuContext) {
  const items = settings.mode === 'auto'
    ? context.pages.filter(p => !p.unavailable).map(p => ({ id: p.id, label: p.name, pageId: p.id, disabled: false }))
    : settings.items
  return items.map(item => {
    const page = context.pages.find(p => p.id === item.pageId || p.projectPageId === item.pageId)
    return { ...item, label: item.label || page?.name || '未配置页面', target: page?.id || '',
      disabled: item.disabled || !page || page.unavailable === true,
      active: !!page && (context.currentPageId === page.id || context.currentPageId === page.projectPageId) }
  })
}
