import mqtt, { type MqttClient } from 'mqtt'
import type { ConnectionConfig } from './legacy-api'
import { normalizePointValues, parseLegacyJson } from './point-protocol'
import { uid, type PointValue } from './types'

export type ConnectionStatus =
  | 'disconnected'
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'error'
export function createMqttSource(
  config: ConnectionConfig,
  credentials: { username: string; password: string },
  onStatus: (status: ConnectionStatus, error?: string) => void,
  onValues: (values: Record<string, PointValue>, gatewayId?: string) => void,
) {
  let disposed = false
  let gateways = new Set<string>()
  let subscribed = new Set<string>()
  const client: MqttClient = mqtt.connect(config.mqttUrl, {
    clientId: 'scada_studio_' + uid(),
    clean: true,
    reconnectPeriod: config.reconnectPeriod,
    connectTimeout: 5000,
    keepalive: 30,
    resubscribe: false,
    username: credentials.username || undefined,
    password: credentials.password || undefined,
  })
  function topics() {
    return new Set([
      config.pointTopic,
      ...[...gateways].map((id) => config.gatewayTopicPrefix + id),
    ])
  }
  function reconcile() {
    if (disposed || !client.connected) return
    const wanted = topics()
    const removed = [...subscribed].filter((topic) => !wanted.has(topic))
    if (removed.length) client.unsubscribe(removed)
    const added = [...wanted].filter((topic) => !subscribed.has(topic))
    subscribed = wanted
    if (!added.length) return
    client.subscribe(added, { qos: 0 }, (error, granted) => {
      if (disposed) return
      if (error || granted?.some((grant) => Number(grant.qos) === 128)) {
        for (const topic of added) subscribed.delete(topic)
        onStatus('error', 'MQTT 主题订阅失败，请检查账号权限与主题')
      }
    })
  }
  onStatus('connecting')
  client.on('connect', () => {
    if (disposed) return
    subscribed.clear()
    onStatus('connected')
    reconcile()
  })
  client.on('reconnect', () => {
    if (!disposed) onStatus('reconnecting', 'MQTT 正在重新连接')
  })
  client.on('offline', () => {
    if (!disposed) onStatus('reconnecting', 'MQTT 已离线，等待重连')
  })
  client.on('close', () => {
    if (!disposed) onStatus('reconnecting', 'MQTT 连接已断开')
  })
  client.on('error', () => {
    if (!disposed) onStatus('error', 'MQTT 连接失败，请检查地址、网络及账号密码')
  })
  client.on('message', (topic, payload) => {
    if (disposed || !topics().has(topic)) return
    try {
      const values = normalizePointValues(parseLegacyJson(payload.toString()))
      onValues(
        values,
        topic === config.pointTopic ? undefined : topic.slice(config.gatewayTopicPrefix.length),
      )
    } catch {
      /* Ignore malformed telemetry; it must not interrupt later valid packets. */
    }
  })
  return {
    setGateways(ids: Iterable<string>) {
      gateways = new Set(ids)
      reconcile()
    },
    disconnect() {
      disposed = true
      client.removeAllListeners()
      client.on('error', () => {})
      client.end(true)
    },
  }
}
