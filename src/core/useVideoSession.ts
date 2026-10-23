import { computed, onScopeDispose, ref, watch, type Ref } from 'vue'
import { createLegacyApi } from './legacy-api'
import { createVideoApi, sessionMedia, terminalVideoStatus, type VideoSession } from './video-api'
import { videoConfigured, type VideoSettings } from './video'
import { useDataSourceStore } from '../stores/data-source'
import { useAuthStore } from '../stores/auth'

/** Each mounted video owns its own viewer lease; media URLs and handles never enter project data. */
export function useVideoSession(
  config: Ref<VideoSettings>,
  preview: Ref<boolean>,
  restart: Ref<number>,
) {
  const data = useDataSourceStore(),
    auth = useAuthStore()
  const media = ref<{ source: string; protocol: VideoSettings['protocol'] }>(),
    pending = ref(false),
    error = ref(''),
    notice = ref('')
  let stop = () => {}
  const key = computed(() =>
    JSON.stringify([
      config.value.sourceKind,
      config.value.deviceId,
      config.value.channelId,
      config.value.rtspUrl,
      config.value.outputProtocol,
      config.value.transport,
      config.value.rtpMode,
      config.value.preferredStreamCode,
    ]),
  )
  watch(
    [
      key,
      preview,
      restart,
      () => data.config.apiBase,
      () => data.config.clientId,
      () => auth.authenticated,
    ],
    (_, __, onCleanup) => {
      media.value = undefined
      pending.value = false
      error.value = ''
      notice.value = ''
      const settings = { ...config.value }
      if (!preview.value || settings.sourceKind === 'direct' || !videoConfigured(settings)) return
      if (!auth.authenticated) {
        error.value = '请先登录后再播放监控视频'
        return
      }
      // Capture the server address, so cleanup cannot close an identically named handle on another server.
      const connection = { ...data.config },
        issuedToken = auth.token
      const api = createVideoApi(
        createLegacyApi(
          () => connection,
          () => auth.token || issuedToken,
          { onUnauthorized: auth.expire },
        ),
      )
      let active = true,
        session: VideoSession | undefined,
        timer: ReturnType<typeof setTimeout> | undefined,
        checking = false
      const released = new Set<string>()
      const release = (handle: string) => {
        if (released.has(handle)) return
        released.add(handle)
        void api.close(settings.sourceKind, handle).catch(() => {})
      }
      const fail = (message: string) => {
        clearTimeout(timer)
        media.value = undefined
        pending.value = false
        error.value = message
        if (session) release(session.streamHandle)
      }
      const update = (value: VideoSession) => {
        if (session && value.streamHandle !== session.streamHandle)
          throw new Error('视频后台返回了不匹配的观看会话')
        session = value
        if (terminalVideoStatus(value.status)) throw new Error('观看会话已结束，请重新连接视频')
        if (
          !Number.isFinite(value.heartbeatIntervalSeconds) ||
          value.heartbeatIntervalSeconds <= 0 ||
          value.heartbeatIntervalSeconds > 3600
        )
          throw new Error('视频后台未返回有效心跳间隔')
        if (!['PLAYING', 'PAUSED'].includes(value.status))
          throw new Error('视频尚未就绪，请稍后重新连接')
        const expiry = value.leaseExpireTime ? Date.parse(value.leaseExpireTime) : NaN
        if (Number.isFinite(expiry) && expiry <= Date.now())
          throw new Error('观看会话已过期，请重新连接视频')
        media.value = sessionMedia(value)
      }
      const schedule = () => {
        clearTimeout(timer)
        if (active && session && !released.has(session.streamHandle))
          timer = setTimeout(() => void refresh(false), session.heartbeatIntervalSeconds * 1000)
      }
      const refresh = async (query: boolean) => {
        if (!active || !session || checking || released.has(session.streamHandle)) return
        checking = true
        try {
          const current = session
          if (query) {
            const result = await api.query(settings.sourceKind, current.streamHandle)
            if (!active) return
            update(result)
          } else {
            const result = await api.heartbeat(settings.sourceKind, current.streamHandle)
            if (!active) return
            if (result.accepted) {
              if (result.session) update(result.session)
              else
                update({
                  ...current,
                  status: result.status || current.status,
                  leaseExpireTime: result.leaseExpireTime || current.leaseExpireTime,
                })
            } else {
              const result = await api.query(settings.sourceKind, current.streamHandle)
              if (!active) return
              update(result)
            }
          }
          notice.value = ''
        } catch {
          if (!active) return
          const expiry = session.leaseExpireTime ? Date.parse(session.leaseExpireTime) : NaN
          if (released.has(session.streamHandle)) return
          if (
            terminalVideoStatus(session.status) ||
            !media.value ||
            (Number.isFinite(expiry) && expiry <= Date.now())
          )
            fail('观看会话不可用，请重新连接视频')
          else notice.value = '暂未确认视频会话状态，正在重试续租'
        } finally {
          checking = false
          if (active) schedule()
        }
      }
      const visible = () => {
        if (document.visibilityState === 'visible') void refresh(true)
      }
      stop = () => {
        if (!active) return
        active = false
        clearTimeout(timer)
        media.value = undefined
        pending.value = false
        if (session) release(session.streamHandle)
      }
      const stopThis = stop
      document.addEventListener('visibilitychange', visible)
      window.addEventListener('pagehide', stopThis)
      onCleanup(() => {
        stopThis()
        document.removeEventListener('visibilitychange', visible)
        window.removeEventListener('pagehide', stopThis)
      })
      pending.value = true
      void (async () => {
        try {
          const opened = await api.open(settings)
          if (!active) {
            release(opened.streamHandle)
            return
          }
          session = opened
          // Confirm a new lease before exposing its URL to the media player.
          if (opened.status !== 'PLAYING') throw new Error('视频尚未就绪，请检查后台设备和通道状态')
          if (
            !Number.isFinite(opened.heartbeatIntervalSeconds) ||
            opened.heartbeatIntervalSeconds <= 0
          )
            throw new Error('视频后台未返回有效心跳间隔')
          const renewed = await api.heartbeat(settings.sourceKind, opened.streamHandle)
          if (!active) return
          if (!renewed.accepted) throw new Error('后台未接受观看续租，请重新连接')
          if (renewed.session) update(renewed.session)
          else
            update({
              ...opened,
              status: renewed.status || opened.status,
              leaseExpireTime: renewed.leaseExpireTime || opened.leaseExpireTime,
            })
          pending.value = false
          schedule()
        } catch (cause) {
          if (active) fail(cause instanceof Error ? cause.message : '打开视频会话失败')
        }
      })()
    },
    { immediate: true, flush: 'sync' },
  )
  onScopeDispose(() => stop())
  return { media, pending, error, notice }
}
