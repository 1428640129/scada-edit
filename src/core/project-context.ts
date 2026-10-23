export interface ProjectContext {
  tenantId?: string
  projectId: string
  projectPageId: string
  runtime: boolean
}
export function backendId(value: unknown, optional = false): string {
  if (value === undefined || value === null || value === '') {
    if (optional) return ''
    throw new Error('缺少项目或页面 ID')
  }
  if (typeof value === 'number' && !Number.isSafeInteger(value))
    throw new Error('ID 精度已丢失，请使用字符串 ID')
  if (typeof value !== 'string' && typeof value !== 'number') throw new Error('ID 格式不正确')
  const id = String(value).trim()
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(id)) throw new Error('ID 只能包含数字、字母、短横线和下划线')
  return id
}
export function isRuntimeAddress(url = new URL(location.href)) {
  const index = url.hash.indexOf('?')
  const hash = new URLSearchParams(index < 0 ? '' : url.hash.slice(index + 1))
  return /\/preview\/?$/.test(url.pathname) || /^#\/preview(?:\?|$)/.test(url.hash) ||
    (url.searchParams.get('mode') ?? hash.get('mode')) === 'runtime'
}
export function readProjectContext(url = new URL(location.href)): ProjectContext {
  const hashIndex = url.hash.indexOf('?')
  const hash = new URLSearchParams(hashIndex < 0 ? '' : url.hash.slice(hashIndex + 1))
  const get = (key: string) => url.searchParams.get(key) ?? hash.get(key)
  const tenantId = backendId(get('tenantId'), true)
  const explicitProject = get('projectId')
  const explicitPage = get('projectPageId') ?? get('pageId')
  let projectId = backendId(explicitProject, true)
  let projectPageId = backendId(explicitPage, true)
  // Never combine an incoming project with a stale page from a different project.
  if (!tenantId && explicitProject === null && explicitPage === null) {
    projectId = backendId(sessionStorage.getItem('engena-editor-project-id'), true)
    projectPageId = backendId(sessionStorage.getItem('engena-editor-default-page-id'), true)
  }
  return {
    projectId,
    projectPageId,
    runtime: isRuntimeAddress(url),
    ...(tenantId ? { tenantId } : {}),
  }
}
export function rememberProjectContext(projectId: string, projectPageId = '') {
  try {
    for (const [key, value] of [
      ['engena-editor-project-id', projectId],
      ['engena-editor-default-page-id', projectPageId],
    ]) {
      if (value) sessionStorage.setItem(key, value)
      else sessionStorage.removeItem(key)
    }
  } catch {
    /* URL parameters remain authoritative when session storage is unavailable. */
  }
}
export function clearProjectContext() {
  try {
    sessionStorage.removeItem('engena-editor-project-id')
    sessionStorage.removeItem('engena-editor-default-page-id')
  } catch {
    /* Best effort cleanup. */
  }
}
export function syncProjectAddress(projectId: string, projectPageId = '') {
  const url = new URL(location.href)
  const hashIndex = url.hash.indexOf('?')
  const hash = new URLSearchParams(hashIndex < 0 ? '' : url.hash.slice(hashIndex + 1))
  const query = hashIndex >= 0 ? hash : url.searchParams
  for (const key of ['projectId', 'projectPageId', 'pageId']) {
    url.searchParams.delete(key)
    hash.delete(key)
  }
  if (projectId) query.set('projectId', projectId)
  if (projectPageId) query.set('projectPageId', projectPageId)
  if (hashIndex >= 0)
    url.hash = url.hash.slice(0, hashIndex) + (hash.size ? '?' + hash.toString() : '')
  history.replaceState(history.state, '', url)
  rememberProjectContext(projectId, projectPageId)
}
export function projectAddress(projectId: string, projectPageId: string, runtime = true) {
  const url = new URL(location.href)
  const tenantId = readProjectContext(url).tenantId
  url.search = ''
  url.hash = ''
  url.pathname = url.pathname
    .replace(/(?:edit|preview)\/?$/, '')
    .replace(/index\.html$/, '')
    .replace(/\/?$/, '/')
  if (runtime) url.pathname += 'preview'
  if (tenantId) url.searchParams.set('tenantId', tenantId)
  url.searchParams.set('projectId', backendId(projectId))
  if (projectPageId) url.searchParams.set('projectPageId', backendId(projectPageId))
  return url.href
}
