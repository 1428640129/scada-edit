import { isRasterDataUrl } from './assets'

export interface VideoSettings {
  sourceKind: 'gb' | 'rtsp' | 'direct'
  deviceId: string
  deviceName: string
  channelId: string
  channelName: string
  rtspUrl: string
  transport: 'TCP' | 'UDP'
  rtpMode: 'UDP' | 'TCP_ACTIVE' | 'TCP_PASSIVE'
  preferredStreamCode: string
  outputProtocol: 'HLS' | 'HTTP_FLV' | 'WS_FLV' | 'WEBRTC'
  videoOnly: boolean
  source: string
  protocol: 'auto' | 'hls' | 'native' | 'iframe' | 'http-flv' | 'ws-flv' | 'webrtc'
  poster: string
  autoplay: boolean
  muted: boolean
  controls: boolean
  fit: 'contain' | 'cover'
  retryCount: number
  retryDelay: number
}
export function createVideoSettings(): VideoSettings {
  return {
    sourceKind: 'gb',
    deviceId: '',
    deviceName: '',
    channelId: '',
    channelName: '',
    rtspUrl: '',
    transport: 'TCP',
    rtpMode: 'UDP',
    preferredStreamCode: '',
    outputProtocol: 'HTTP_FLV',
    videoOnly: false,
    source: '',
    protocol: 'auto',
    poster: '',
    autoplay: true,
    muted: true,
    controls: true,
    fit: 'contain',
    retryCount: 3,
    retryDelay: 3,
  }
}
export const videoOutputOptions = [
  { label: 'HTTP-FLV', value: 'HTTP_FLV' },
  { label: 'WebSocket-FLV', value: 'WS_FLV' },
  { label: 'HLS', value: 'HLS' },
  { label: 'WebRTC', value: 'WEBRTC' },
]
export function rtspSource(value: unknown) {
  if (value == null || value === '') return ''
  if (typeof value !== 'string' || value.length > 4000 || /[\r\n]/.test(value))
    throw new Error('请填写单路 RTSP 地址')
  const source = value.trim()
  if (!source) return ''
  try {
    const url = new URL(source)
    if (!['rtsp:', 'rtsps:'].includes(url.protocol) || !url.hostname) throw new Error()
  } catch {
    throw new Error('RTSP 地址格式不正确，请使用 rtsp:// 或 rtsps:// 地址')
  }
  return source
}
export function videoConfigured(settings: VideoSettings) {
  return settings.sourceKind === 'gb'
    ? !!settings.deviceId && !!settings.channelId
    : settings.sourceKind === 'rtsp'
    ? !!settings.rtspUrl
    : !!settings.source
}
export function videoSource(value: unknown): string {
  if (value == null || value === '') return ''
  if (typeof value !== 'string' || value.length > 4000)
    throw new Error('视频地址需要为不超过 4000 字符的网址')
  const source = value.trim()
  if (!source) return ''
  if (/^rtsp:/i.test(source))
    throw new Error('RTSP 需先由视频平台转换，请填写 m3u8、HTTP 视频或平台播放页地址')
  if (!/^https?:\/\//i.test(source) && !/^\/(?!\/)/.test(source))
    throw new Error('请填写 HTTP、HTTPS 或以 / 开头的视频地址')
  try {
    const url = new URL(source, 'http://localhost')
    if (!/^https?:$/.test(url.protocol) || url.username || url.password) throw new Error()
  } catch {
    throw new Error('视频地址格式不正确，请使用平台提供的播放链接')
  }
  return source
}
export function parseVideoSettings(input: unknown): VideoSettings {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new Error('监控视频配置格式不正确')
  const raw = input as Record<string, unknown>,
    settings = createVideoSettings()
  // Pages saved before backend integration used a direct playback URL.
  settings.sourceKind =
    raw.sourceKind === undefined ? 'direct' : (raw.sourceKind as VideoSettings['sourceKind'])
  if (!['gb', 'rtsp', 'direct'].includes(settings.sourceKind)) throw new Error('不支持的视频来源')
  for (const key of [
    'deviceId',
    'deviceName',
    'channelId',
    'channelName',
    'preferredStreamCode',
  ] as const) {
    if (raw[key] === undefined) continue
    if (typeof raw[key] !== 'string' || raw[key].length > 200)
      throw new Error('视频设备、通道或来源编码格式不正确')
    settings[key] = raw[key].trim()
  }
  settings.rtspUrl = rtspSource(raw.rtspUrl)
  if (raw.transport !== undefined && !['TCP', 'UDP'].includes(String(raw.transport)))
    throw new Error('不支持的 RTSP 拉流传输方式')
  if (raw.transport) settings.transport = raw.transport as VideoSettings['transport']
  if (
    raw.rtpMode !== undefined &&
    !['UDP', 'TCP_ACTIVE', 'TCP_PASSIVE'].includes(String(raw.rtpMode))
  )
    throw new Error('不支持的 RTP 传输方式')
  if (raw.rtpMode) settings.rtpMode = raw.rtpMode as VideoSettings['rtpMode']
  if (
    raw.outputProtocol !== undefined &&
    !videoOutputOptions.some((option) => option.value === raw.outputProtocol)
  )
    throw new Error('请选择浏览器支持的视频输出协议')
  if (raw.outputProtocol)
    settings.outputProtocol = raw.outputProtocol as VideoSettings['outputProtocol']
  settings.videoOnly = raw.videoOnly === true
  settings.source = videoSource(raw.source)
  if (
    raw.protocol !== undefined &&
    !['auto', 'hls', 'native', 'iframe', 'http-flv', 'ws-flv', 'webrtc'].includes(
      String(raw.protocol),
    )
  )
    throw new Error('不支持的视频播放方式')
  if (raw.protocol) settings.protocol = raw.protocol as VideoSettings['protocol']
  if (raw.poster)
    settings.poster = isRasterDataUrl(raw.poster) ? (raw.poster as string) : videoSource(raw.poster)
  for (const key of ['autoplay', 'muted', 'controls'] as const)
    if (typeof raw[key] === 'boolean') settings[key] = raw[key]
  if (raw.fit !== undefined && !['contain', 'cover'].includes(String(raw.fit)))
    throw new Error('不支持的视频画面适配方式')
  if (raw.fit) settings.fit = raw.fit as VideoSettings['fit']
  for (const [key, min, max] of [
    ['retryCount', 0, 10],
    ['retryDelay', 1, 30],
  ] as const) {
    if (raw[key] === undefined) continue
    const value = raw[key]
    if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max)
      throw new Error('视频重连次数应为 0–10，重连间隔应为 1–30 秒')
    settings[key] = value
  }
  return settings
}
export function videoProtocol(settings: VideoSettings) {
  return settings.protocol === 'auto'
    ? /\.m3u8$/i.test(new URL(settings.source || '/', 'http://localhost').pathname)
      ? 'hls'
      : /\.flv$/i.test(new URL(settings.source || '/', 'http://localhost').pathname)
      ? 'http-flv'
      : 'native'
    : settings.protocol
}
