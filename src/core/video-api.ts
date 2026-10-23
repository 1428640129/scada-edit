import { isRecord, textId } from './point-protocol'
import type { createLegacyApi } from './legacy-api'
import type { VideoSettings } from './video'
export interface VideoSession {
  streamHandle: string
  outputProtocol: string
  playUrl: string | null
  status: string
  heartbeatIntervalSeconds: number
  leaseExpireTime: string | null
  errorCode?: string
}
const payload = (raw: unknown) => (isRecord(raw) && 'data' in raw ? raw.data : raw)
export function parseVideoSession(raw: unknown): VideoSession {
  const value = payload(raw)
  if (!isRecord(value)) throw new Error('视频后台未返回有效播放会话')
  const handle = textId(value.streamHandle)
  if (!handle) throw new Error('视频后台未返回观看句柄')
  return {
    streamHandle: handle,
    outputProtocol: textId(value.outputProtocol),
    playUrl: typeof value.playUrl === 'string' ? value.playUrl : null,
    status: textId(value.status),
    heartbeatIntervalSeconds: Number(value.heartbeatIntervalSeconds),
    leaseExpireTime: typeof value.leaseExpireTime === 'string' ? value.leaseExpireTime : null,
    errorCode: textId(value.errorCode),
  }
}
export function terminalVideoStatus(status: string) {
  return ['CLOSED', 'EXPIRED', 'FAILED', 'STOPPED'].includes(status)
}
export function sessionMedia(session: VideoSession): {
  source: string
  protocol: VideoSettings['protocol']
} {
  const kinds: Record<string, VideoSettings['protocol']> = {
    HLS: 'hls',
    HTTP_FLV: 'http-flv',
    WS_FLV: 'ws-flv',
    WEBRTC: 'webrtc',
  }
  const protocol = kinds[session.outputProtocol]
  if (!protocol || !session.playUrl) throw new Error('视频后台未返回可在浏览器播放的地址')
  const source = session.playUrl.trim()
  let url: URL
  try {
    url = new URL(source, location.origin)
  } catch {
    throw new Error('视频后台返回的播放地址无效')
  }
  const schemes = session.outputProtocol === 'WS_FLV' ? ['ws:', 'wss:'] : ['http:', 'https:']
  if (!schemes.includes(url.protocol) || url.username || url.password)
    throw new Error('视频后台返回的播放协议不受支持')
  return { source, protocol }
}
export function createVideoApi(api: ReturnType<typeof createLegacyApi>) {
  const root = '/video/gb28181',
    rtsp = '/video/stream',
    path = encodeURIComponent
  const post = (url: string, body: unknown, timeoutMs = 10000) =>
    api.request(url, {}, body, 'POST', { timeoutMs })
  return {
    devices: (name = '', page = 1) => api.list(root + '/queryDevicePage', { name }, page, 100),
    channels: (deviceId: string, page = 1) =>
      api.list(root + '/queryChannelPage/' + path(deviceId), {}, page, 100),
    async open(config: VideoSettings) {
      return parseVideoSession(
        await (config.sourceKind === 'gb'
          ? post(
              root + '/openChannelPreview/' + path(config.channelId),
              { outputProtocol: config.outputProtocol, rtpMode: config.rtpMode },
              90000,
            )
          : post(
              rtsp + '/openRtsp',
              {
                rtspUrl: config.rtspUrl,
                outputProtocol: config.outputProtocol,
                transport: config.transport,
                ...(config.preferredStreamCode
                  ? { preferredStreamCode: config.preferredStreamCode }
                  : {}),
              },
              90000,
            )),
      )
    },
    async query(kind: VideoSettings['sourceKind'], handle: string) {
      return parseVideoSession(
        await api.request(
          (kind === 'gb' ? root + '/queryPreviewSession/' : rtsp + '/queryStreamSession/') +
            path(handle),
        ),
      )
    },
    async heartbeat(kind: VideoSettings['sourceKind'], handle: string) {
      const raw = payload(
        await post(
          kind === 'gb' ? root + '/heartbeatPreviewSessions' : rtsp + '/heartbeatStreams',
          { streamHandles: [handle] },
        ),
      )
      const items = Array.isArray(raw)
        ? raw
        : isRecord(raw) && Array.isArray(raw.items)
        ? raw.items
        : []
      const item = items.filter(isRecord).find((item) => textId(item.streamHandle) === handle)
      if (!item || (kind === 'gb' ? item.success !== true : item.accepted !== true))
        return { accepted: false as const }
      return {
        accepted: true as const,
        session: item.session ? parseVideoSession(item.session) : undefined,
        status: textId(item.status),
        leaseExpireTime:
          typeof item.leaseExpireTime === 'string' ? item.leaseExpireTime : undefined,
      }
    },
    close: (kind: VideoSettings['sourceKind'], streamHandle: string) =>
      api.request(
        kind === 'gb' ? root + '/closePreviewSession' : rtsp + '/closeStream',
        {},
        { streamHandle },
        'POST',
        { timeoutMs: 10000, keepalive: true },
      ),
  }
}
