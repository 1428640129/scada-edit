import { isRecord } from './point-protocol'
import { normalizeConnection } from './legacy-api'

export const AUTH_KEY = 'scada-studio.auth.v1'
export const CREDENTIALS_KEY = 'scada-studio.credentials.v1'
export const CONNECTION_KEY = 'scada-studio.connection.v1'
const LEGACY_TOKEN_KEY = 'kujieEdit-Token'

export function runtimeSettings() {
  const raw = (window as unknown as { SCADA_CONFIG?: unknown }).SCADA_CONFIG
  return isRecord(raw) ? raw : {}
}
export function readConnection() {
  const defaults = runtimeSettings()
  try {
    return normalizeConnection({
      ...defaults,
      ...JSON.parse(localStorage.getItem(CONNECTION_KEY) || '{}'),
    })
  } catch {
    return normalizeConnection(defaults)
  }
}
export function normalizeToken(value: unknown): string {
  return typeof value === 'string'
    ? value
        .trim()
        .replace(/^Bearer\s+/i, '')
        .trim()
    : ''
}
export function refreshedToken(response: unknown) {
  if (!isRecord(response)) return ''
  const data = response.data
  if (typeof data === 'string') return normalizeToken(data)
  for (const object of [isRecord(data) ? data : {}, response]) {
    for (const key of ['access_token', 'accessToken', 'token']) {
      const token = normalizeToken(object[key])
      if (token) return token
    }
  }
  return ''
}
export function readSessionToken() {
  let token = ''
  try {
    const session = JSON.parse(sessionStorage.getItem(AUTH_KEY) || '{}')
    const old = JSON.parse(sessionStorage.getItem(CREDENTIALS_KEY) || '{}')
    token =
      normalizeToken(session.token) ||
      normalizeToken(old.token) ||
      normalizeToken(localStorage.getItem(LEGACY_TOKEN_KEY))
    // Migrate the earlier connection credentials without retaining a stale token.
    if (isRecord(old) && 'token' in old) {
      delete old.token
      sessionStorage.setItem(CREDENTIALS_KEY, JSON.stringify(old))
    }
    localStorage.removeItem(LEGACY_TOKEN_KEY)
  } catch {
    /* A query callback can still sign in when storage is unavailable. */
  }
  const url = new URL(location.href)
  const index = url.hash.indexOf('?')
  const hashQuery = index < 0 ? undefined : new URLSearchParams(url.hash.slice(index + 1))
  const incoming = url.searchParams.get('token') ?? hashQuery?.get('token')
  if (incoming !== undefined && incoming !== null) token = normalizeToken(incoming)
  if (url.searchParams.has('token') || hashQuery?.has('token')) {
    url.searchParams.delete('token')
    hashQuery?.delete('token')
    if (index >= 0)
      url.hash = url.hash.slice(0, index) + (hashQuery?.size ? '?' + hashQuery.toString() : '')
    history.replaceState(history.state, '', url)
  }
  saveSessionToken(token)
  return token
}
export function saveSessionToken(token: string) {
  try {
    if (token) sessionStorage.setItem(AUTH_KEY, JSON.stringify({ token }))
    else sessionStorage.removeItem(AUTH_KEY)
  } catch {
    /* The in-memory session continues to work. */
  }
}
export function clearSession() {
  for (const key of [AUTH_KEY, CREDENTIALS_KEY]) {
    try {
      sessionStorage.removeItem(key)
    } catch {
      /* Best effort cleanup. */
    }
  }
  try {
    localStorage.removeItem(LEGACY_TOKEN_KEY)
  } catch {
    /* Best effort cleanup. */
  }
}
export function loginAddress() {
  const configured = runtimeSettings().loginUrl
  const url = new URL(
    typeof configured === 'string' ? configured : 'http://192.168.0.28:5666/auth/login',
    location.origin,
  )
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    (url.origin === location.origin &&
      url.pathname === location.pathname &&
      url.hash === location.hash)
  )
    throw new Error('原系统登录地址配置无效，请检查 settings.js 的 loginUrl')
  return url.href
}
export function refreshInterval() {
  const interval = Number(runtimeSettings().updateTokenInterval)
  return Number.isFinite(interval) && interval >= 1000 ? interval : 5 * 60 * 1000
}

// A trusted published-system frame owns the outer login. Do not accept messages
// or credentials from arbitrary parents; only notify the configured host.
export function notifyPublishHost(type: 'scada:session-expired' | 'scada:session-renewed' | 'scada:page-changed', payload: Record<string, string> = {}) {
  if (window.parent === window) return
  const url = new URL(location.href)
  if (url.searchParams.get('embed') !== 'scada-publish') return
  try {
    const configured = runtimeSettings().publishUrl
    const allowed = new URL(typeof configured === 'string' ? configured : location.protocol + '//' + location.hostname + ':8893/', location.origin)
    if (url.searchParams.get('publishOrigin') !== allowed.origin) return
    window.parent.postMessage({ ...payload, type }, allowed.origin)
  } catch { /* A standalone preview never depends on the host notification. */ }
}
