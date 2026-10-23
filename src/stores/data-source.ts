import { computed, ref, shallowRef, watch } from 'vue'
import { defineStore } from 'pinia'
import { useAuthStore } from './auth'
import { CREDENTIALS_KEY, CONNECTION_KEY, readConnection } from '../core/auth-session'
import {
  createLegacyApi,
  UnauthorizedError,
  normalizeConnection,
  validateConnection,
  type ConnectionConfig,
} from '../core/legacy-api'
import { mockDataSource, mockPoints } from '../core/data-source'
import { normalizePointValues, scaleValue, running } from '../core/point-protocol'
import type { DataPoint, PointBinding, PointValue } from '../core/types'
import type { ConnectionStatus, createMqttSource } from '../core/mqtt-source'

const CONFIG_KEY = CONNECTION_KEY
const AUTH_KEY = CREDENTIALS_KEY
type Reading = { value: PointValue; updatedAt: number }
export const useDataSourceStore = defineStore('data-source', () => {
  const auth = useAuthStore()
  const config = ref<ConnectionConfig>(readConnection())
  const username = ref(''),
    password = ref('')
  try {
    const saved = JSON.parse(sessionStorage.getItem(AUTH_KEY) || '{}')
    username.value = String(saved.username || '')
    password.value = String(saved.password || '')
  } catch {
    /* Credentials are optional. */
  }
  const status = ref<ConnectionStatus>('disconnected')
  const error = ref('')
  const apiError = ref('')
  const commandMessage = ref('')
  const commandError = ref(false)
  const receivedAt = ref(0)
  const catalog = shallowRef<DataPoint[]>([])
  const readings = shallowRef<Record<string, Reading>>({})
  const demoPoints = ref<DataPoint[]>(mockPoints)
  const scopes = new Map<symbol, Set<string>>()
  let mqtt: ReturnType<typeof createMqttSource> | undefined
  let connectionEpoch = 0
  let readingSequence = 0
  let lastTimestamp = 0
  const pending = ref(new Set<string>())
  const api = createLegacyApi(
    () => config.value,
    () => {
      if (!auth.authenticated) throw new UnauthorizedError()
      return auth.token
    },
    { onUnauthorized: auth.expire },
  )
  const points = computed(() =>
    config.value.mode === 'demo'
      ? demoPoints.value
      : catalog.value.map((point) => ({ ...point, ...readings.value[point.id] })),
  )
  const statusText = computed(() =>
    config.value.mode === 'demo'
      ? '演示数据'
      : {
          disconnected: '未连接',
          connecting: '连接中',
          connected: '已连接',
          reconnecting: '重连中',
          error: '连接异常',
        }[status.value],
  )
  function persist() {
    try {
      localStorage.setItem(CONFIG_KEY, JSON.stringify(config.value))
      sessionStorage.setItem(
        AUTH_KEY,
        JSON.stringify({ username: username.value, password: password.value }),
      )
    } catch {
      apiError.value = '浏览器存储不可用，连接配置仅在本次页面生效'
    }
  }
  persist()
  function merge(values: Record<string, PointValue>, gatewayId?: string) {
    const timestamp = Math.max(Date.now(), lastTimestamp + 1)
    lastTimestamp = timestamp
    receivedAt.value = timestamp
    const allowed = new Set(catalog.value.map((point) => point.id))
    const next: Record<string, Reading> = Object.assign(Object.create(null), readings.value)
    if (gatewayId) {
      const known = catalog.value.filter((point) => point.gatewayId === gatewayId)
      for (const point of known) {
        const key = point.pointNum || point.id
        if (Object.hasOwn(values, key)) {
          const reading = { value: values[key], updatedAt: timestamp }
          next[point.id] = reading
        }
      }
    } else
      for (const [id, value] of Object.entries(values))
        if (allowed.has(id)) next[id] = { value, updatedAt: timestamp }
    readings.value = next
  }
  function registerPoints(items: DataPoint[]) {
    const byId = new Map(catalog.value.map((point) => [point.id, point]))
    for (const point of items) byId.set(point.id, { ...byId.get(point.id), ...point })
    catalog.value = [...byId.values()].slice(-10000)
  }
  function registerBindings(bindings: PointBinding[]) {
    registerPoints(
      bindings
        .filter((b) => b.source === 'mqtt')
        .map((b) => ({
          id: b.pointId,
          name: b.name || b.pointId,
          unit: b.suffix,
          value: null,
          gatewayId: b.gatewayId,
          pointNum: b.pointNum,
          deviceId: b.deviceId,
          deviceName: b.deviceName,
        })),
    )
  }
  function updateScopes() {
    const ids = new Set([...scopes.values()].flatMap((ids) => [...ids]))
    mqtt?.setGateways(ids)
  }
  function setGatewayScope(owner: symbol, ids: string[]) {
    scopes.set(owner, new Set(ids.filter(Boolean)))
    updateScopes()
  }
  function releaseGatewayScope(owner: symbol) {
    scopes.delete(owner)
    updateScopes()
  }
  function disconnect() {
    connectionEpoch++
    readingSequence++
    mqtt?.disconnect()
    mqtt = undefined
    status.value = 'disconnected'
    error.value = ''
  }
  async function connect() {
    if (!auth.authenticated) return
    if (config.value.mode !== 'mqtt') config.value = { ...config.value, mode: 'mqtt' }
    if (mqtt && ['connected', 'connecting', 'reconnecting'].includes(status.value)) return
    disconnect()
    try {
      validateConnection(config.value)
    } catch (cause) {
      error.value = (cause as Error).message
      status.value = 'error'
      return
    }
    persist()
    const epoch = connectionEpoch
    status.value = 'connecting'
    readings.value = {}
    try {
      const { createMqttSource } = await import('../core/mqtt-source')
      if (epoch !== connectionEpoch) return
      mqtt = createMqttSource(
        { ...config.value },
        { username: username.value, password: password.value },
        (next, message) => {
          if (epoch === connectionEpoch) {
            status.value = next
            error.value = message || ''
          }
        },
        (values, gatewayId) => {
          if (epoch === connectionEpoch) merge(values, gatewayId)
        },
      )
      updateScopes()
    } catch (cause) {
      if (epoch === connectionEpoch) {
        status.value = 'error'
        const detail = cause instanceof Error ? cause.message.trim() : ''
        error.value = detail ? `无法初始化 MQTT 连接：${detail}` : '无法初始化 MQTT 连接'
      }
    }
  }
  function configure(value: ConnectionConfig, credentials: { username: string; password: string }) {
    disconnect()
    const changedBackend =
      config.value.apiBase !== value.apiBase || config.value.clientId !== value.clientId
    config.value = normalizeConnection(value)
    username.value = credentials.username
    password.value = credentials.password
    readings.value = {}
    receivedAt.value = 0
    apiError.value = ''
    persist()
    if (changedBackend) void auth.checkSession()
  }
  function setMode(mode: 'demo' | 'mqtt') {
    if (mode === config.value.mode) return
    disconnect()
    config.value = { ...config.value, mode }
    persist()
  }
  async function refreshValues(ids: string[]) {
    const unique = [...new Set(ids)].filter(Boolean)
    if (!unique.length) return
    const sequence = readingSequence
    const started = Date.now()
    try {
      for (let i = 0; i < unique.length; i += 200) {
        const response = await api.values(unique.slice(i, i + 200))
        if (sequence !== readingSequence) return
        const incoming = normalizePointValues(response)
        for (const id of Object.keys(incoming))
          if ((readings.value[id]?.updatedAt || 0) > started) delete incoming[id]
        merge(incoming)
      }
      apiError.value = ''
    } catch (cause) {
      if (sequence === readingSequence) apiError.value = (cause as Error).message
    }
  }
  function subscribe(listener: (points: DataPoint[]) => void) {
    let stopDemo: (() => void) | undefined
    const stopMode = watch(
      () => config.value,
      ({ mode }) => {
        stopDemo?.()
        stopDemo = undefined
        if (mode === 'demo')
          stopDemo = mockDataSource.subscribe((values) => {
            demoPoints.value = values
          })
        else {
          void connect()
          void refreshValues(catalog.value.map((p) => p.id))
        }
      },
      { immediate: true },
    )
    const stopValues = watch(points, (values) => listener(values), { immediate: true })
    return () => {
      stopMode()
      stopDemo?.()
      stopValues()
    }
  }
  async function write(binding: PointBinding, value: PointValue, button = false) {
    if (!auth.authenticated) throw new UnauthorizedError()
    if (binding.source !== 'mqtt' || binding.access !== 'readwrite') return
    if (config.value.mode !== 'mqtt') throw new Error('请先切换到原系统 MQTT 数据源')
    if (status.value !== 'connected') throw new Error('MQTT 未连接，请先连接后再操作')
    if (pending.value.has(binding.pointId)) return
    let output = value
    if (button) {
      if (binding.action === 'set0') output = 0
      else if (binding.action === 'toggle') {
        const reading = readings.value[binding.pointId]
        if (!reading || reading.value === null) throw new Error('尚未收到点位实时值，无法切换')
        output = running(reading.value) ? 0 : 1
      } else if (binding.action === 'custom') output = binding.controlValue ?? ''
      else output = 1
    }
    if (typeof output === 'boolean') output = output ? 1 : 0
    output = scaleValue(output, binding.writeSign, binding.writeFactor)
    pending.value = new Set([...pending.value, binding.pointId])
    commandMessage.value = '正在下发…'
    commandError.value = false
    try {
      await api.write(binding.pointId, output)
      commandMessage.value = '指令已下发，等待设备反馈'
    } catch (cause) {
      commandError.value = true
      commandMessage.value = (cause as Error).message
      throw cause
    } finally {
      const next = new Set(pending.value)
      next.delete(binding.pointId)
      pending.value = next
    }
  }
  auth.onSessionEnd(() => {
    disconnect()
    username.value = ''
    password.value = ''
    readings.value = {}
    catalog.value = []
    scopes.clear()
    receivedAt.value = 0
    apiError.value = ''
    pending.value = new Set()
  })
  return {
    config,
    username,
    password,
    status,
    statusText,
    error,
    apiError,
    commandMessage,
    commandError,
    receivedAt,
    points,
    catalog,
    readings,
    pending,
    api,
    configure,
    setMode,
    connect,
    disconnect,
    registerPoints,
    registerBindings,
    setGatewayScope,
    releaseGatewayScope,
    refreshValues,
    subscribe,
    write,
  }
})
