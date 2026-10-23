import { runtimeSettings } from './auth-session'
import { backendId, readProjectContext } from './project-context'
export function publishedSystemAddress(projectId: string, projectPageId: string) {
  const configured = runtimeSettings().publishUrl
  const url = new URL(typeof configured === 'string' ? configured : location.protocol + '//' + location.hostname + ':8893/', location.origin)
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('发布端地址配置不正确')
  const tenantId = readProjectContext().tenantId
  url.search = ''; url.hash = ''
  if (tenantId) url.searchParams.set('tenantId', tenantId)
  url.searchParams.set('projectId', backendId(projectId))
  url.searchParams.set('projectPageId', backendId(projectPageId))
  return url.href
}
