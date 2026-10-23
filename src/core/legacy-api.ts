import { isRecord, parseLegacyJson } from './point-protocol'
export interface ConnectionConfig {
  mode: 'demo' | 'mqtt'
  apiBase: string
  clientId: string
  mqttUrl: string
  pointTopic: string
  gatewayTopicPrefix: string
  reconnectPeriod: number
}
export const connectionDefaults: ConnectionConfig = {
  mode: 'demo',
  apiBase: '/api',
  clientId: 'e5cd7e4891bf95d1d19206ce24a7b32e',
  mqttUrl: 'ws://192.168.0.215:8083/mqtt',
  pointTopic: '/pointId/data',
  gatewayTopicPrefix: '/gateway/data/',
  reconnectPeriod: 1000,
}
export function normalizeConnection(raw: unknown): ConnectionConfig {
  const config = { ...connectionDefaults }
  if (!isRecord(raw)) return config
  for (const key of ['apiBase', 'clientId', 'mqttUrl', 'pointTopic', 'gatewayTopicPrefix'] as const)
    if (typeof raw[key] === 'string') config[key] = raw[key].trim()
  config.mode = raw.mode === 'mqtt' ? 'mqtt' : 'demo'
  if (typeof raw.reconnectPeriod === 'number')
    config.reconnectPeriod = Math.max(1000, Math.min(60000, raw.reconnectPeriod))
  return config
}
export function validateConnection(config: ConnectionConfig) {
  if (!/^wss?:\/\//i.test(config.mqttUrl)) throw new Error('MQTT 地址需要使用 ws:// 或 wss://')
  const url = new URL(config.mqttUrl)
  if (!url.hostname || url.username || url.password)
    throw new Error('请使用有效的 MQTT 地址，账号密码在单独的字段填写')
  if (location.protocol === 'https:' && url.protocol !== 'wss:')
    throw new Error('HTTPS 页面需要使用 wss:// MQTT 地址')
  if (!config.pointTopic || /[+#]/.test(config.pointTopic))
    throw new Error('请输入原系统完整的点位主题')
  if (!config.apiBase || (!config.apiBase.startsWith('/') && !/^https?:\/\//i.test(config.apiBase)))
    throw new Error('API 地址需为 /api 或完整的 HTTP 地址')
}
export class UnauthorizedError extends Error {
  constructor() {
    super('登录已失效，请返回原系统重新登录')
    this.name = 'UnauthorizedError'
  }
}
interface ApiOptions {
  cache?: RequestCache
  onUnauthorized?: (sentToken: string) => void
  timeoutMs?: number
}
const languageHeaders = {
  'Accept-Language': 'zh_CN',
  'Content-Language': 'zh_CN',
}
export function createLegacyApi(
  config: () => ConnectionConfig,
  token: () => string,
  options: ApiOptions = {},
) {
  async function request(
    path: string,
    params: Record<string, string | number> = {},
    body?: unknown,
    method?: 'GET' | 'POST' | 'PUT' | 'DELETE',
    requestOptions: { timeoutMs?: number; keepalive?: boolean } = {},
  ) {
    const base = config().apiBase.replace(/\/$/, '')
    const url = new URL(base + path, location.origin)
    for (const [key, value] of Object.entries(params))
      if (value !== '') url.searchParams.set(key, String(value))
    const controller = new AbortController()
    const timer = setTimeout(
      () => controller.abort(),
      requestOptions.timeoutMs ?? options.timeoutMs ?? 15000,
    )
    try {
      const headers: Record<string, string> = {
        ...languageHeaders,
        'Content-Type': 'application/json;charset=utf-8',
      }
      const multipart = body instanceof FormData
      if (multipart) delete headers['Content-Type']
      if (config().clientId) headers.clientid = config().clientId
      const sentToken = token()
        .trim()
        .replace(/^Bearer\s+/i, '')
      if (sentToken) headers.Authorization = 'Bearer ' + sentToken
      function unauthorized(): never {
        options.onUnauthorized?.(sentToken)
        throw new UnauthorizedError()
      }
      const response = await fetch(url, {
        method: method ?? (body === undefined ? 'GET' : 'POST'),
        headers,
        body: body === undefined ? undefined : multipart ? body : JSON.stringify(body),
        signal: controller.signal,
        keepalive: requestOptions.keepalive,
        cache: options.cache,
      })
      if (response.status === 401) unauthorized()
      const text = await response.text()
      const data = text ? parseLegacyJson(text) : { code: response.status }
      const code = isRecord(data) ? Number(data.code ?? response.status) : response.status
      if (code === 401) unauthorized()
      if (!response.ok || (code !== 200 && code !== 0))
        throw new Error(
          isRecord(data) ? String(data.msg || '后台接口请求失败') : '后台接口请求失败',
        )
      return data
    } catch (error) {
      if (error instanceof SyntaxError)
        throw new Error('接口未返回 JSON，请检查 API 地址或反向代理')
      if (error instanceof TypeError) throw new Error('无法访问后台，请检查地址、网络或跨域设置')
      if (error instanceof DOMException && error.name === 'AbortError')
        throw new Error('后台请求超时')
      throw error
    } finally {
      clearTimeout(timer)
    }
  }
  async function blob(
    path: string,
    params: Record<string, string | number> = {},
    body?: unknown,
    method?: 'GET' | 'POST' | 'PUT' | 'DELETE',
  ) {
    const base = config().apiBase.replace(/\/$/, '')
    const url = new URL(base + path, location.origin)
    for (const [key, value] of Object.entries(params))
      if (value !== '') url.searchParams.set(key, String(value))
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 15000)
    try {
      const headers: Record<string, string> = { ...languageHeaders }
      if (body !== undefined) headers['Content-Type'] = 'application/json;charset=utf-8'
      if (config().clientId) headers.clientid = config().clientId
      const sentToken = token()
        .trim()
        .replace(/^Bearer\s+/i, '')
      if (sentToken) headers.Authorization = 'Bearer ' + sentToken
      function unauthorized(): never {
        options.onUnauthorized?.(sentToken)
        throw new UnauthorizedError()
      }
      const response = await fetch(url, {
        method: method ?? (body === undefined ? 'GET' : 'POST'),
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      })
      if (response.status === 401) unauthorized()
      const file = await response.blob()
      const contentType = (response.headers.get('content-type') || file.type).toLowerCase()
      if (contentType.includes('application/json')) {
        const text = await file.text()
        const data = text ? parseLegacyJson(text) : { code: response.status }
        const code = isRecord(data) ? Number(data.code ?? response.status) : response.status
        if (code === 401) unauthorized()
        throw new Error(
          isRecord(data) ? String(data.msg || data.message || '文件下载失败') : '文件下载失败',
        )
      }
      if (!response.ok) throw new Error('文件下载失败')
      return file
    } catch (error) {
      if (error instanceof SyntaxError)
        throw new Error('接口未返回有效结果，请检查 API 地址或反向代理')
      if (error instanceof TypeError) throw new Error('无法访问后台，请检查地址、网络或跨域设置')
      if (error instanceof DOMException && error.name === 'AbortError')
        throw new Error('后台请求超时')
      throw error
    } finally {
      clearTimeout(timer)
    }
  }
  async function list(
    path: string,
    params: Record<string, string | number> = {},
    page = 1,
    pageSize = 50,
  ) {
    const response = await request(path, { ...params, pageNum: page, pageSize })
    const data = isRecord(response) && isRecord(response.data) ? response.data : response
    const rows = Array.isArray(data)
      ? data
      : isRecord(data) && Array.isArray(data.rows)
      ? data.rows
      : isRecord(data) && Array.isArray(data.data)
      ? data.data
      : []
    return {
      rows: rows.filter(isRecord),
      total:
        isRecord(data) && Number.isFinite(Number(data.total)) ? Number(data.total) : rows.length,
      pageSize,
    }
  }
  async function all(path: string, params: Record<string, string | number> = {}) {
    const rows: Record<string, unknown>[] = []
    for (let page = 1; page <= 100; page++) {
      const result = await list(path, params, page, 100)
      rows.push(...result.rows)
      if (!result.rows.length || rows.length >= result.total || result.rows.length < 100)
        return rows
    }
    throw new Error('列表超过 10000 条，请缩小查询范围')
  }
  return {
    request,
    blob,
    list,
    all,
    write: (pointId: string, controlValue: unknown) =>
      request('/point/writePointReturnValue', {}, { pointId, controlValue }),
    values: (pointIdList: string[]) =>
      request('/editor/component/getPointValuesByPointIds', {}, { pointIdList }),
    refresh: () => request('/auth/refresh', {}, {}),
    tableTemplate: () => blob('/editor/component/getImportTableTemplate', {}, undefined, 'POST'),
    importTable: (file: File) => {
      const data = new FormData()
      data.append('file', file)
      return request('/editor/component/importTable', {}, data)
    },
  }
}
