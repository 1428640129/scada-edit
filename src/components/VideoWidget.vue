<script setup lang="ts">
import { computed, ref, toRef, watch } from 'vue'
import type Hls from 'hls.js'
import type { WidgetConfig } from '../core/widgets'
import { createVideoSettings, videoConfigured, videoProtocol } from '../core/video'
import { useVideoSession } from '../core/useVideoSession'
import AppIcon from './AppIcon.vue'
const props = defineProps<{ config: WidgetConfig; preview: boolean }>()
const configuration = computed(() => props.config.video || createVideoSettings())
const restart = ref(0)
const lease = useVideoSession(configuration, toRef(props, 'preview'), restart)
const configured = computed(() => videoConfigured(configuration.value))
const settings = computed(() =>
  configuration.value.sourceKind === 'direct'
    ? configuration.value
    : {
        ...configuration.value,
        source: lease.media.value?.source || '',
        protocol: lease.media.value?.protocol || 'hls',
      },
)
const protocol = computed(() => videoProtocol(settings.value))
const media = ref<HTMLVideoElement>()
const state = ref<
  'idle' | 'loading' | 'playing' | 'paused' | 'blocked' | 'retrying' | 'error' | 'ready'
>('idle')
const error = ref(''),
  retry = ref(0)
const mixed = computed(
  () => location.protocol === 'https:' && /^(http|ws):/i.test(settings.value.source),
)
const enabled = computed(() => props.preview && !!settings.value.source && !mixed.value)
const status = computed(() => {
  if (!props.preview) return '待预览'
  if (!configured.value) return '未配置'
  if (lease.pending.value) return '申请播放中'
  if (lease.error.value) return '连接失败'
  if (mixed.value) return '无法连接'
  return {
    idle: '待播放',
    loading: '正在连接',
    playing: '正在播放',
    paused: '已暂停',
    blocked: '等待播放',
    retrying: `重连 ${retry.value}/${settings.value.retryCount}`,
    error: '连接失败',
    ready: '页面已载入',
  }[state.value]
})
function blocked(cause: unknown) {
  if (cause instanceof DOMException && cause.name === 'NotAllowedError') state.value = 'blocked'
}
function manualPlay() {
  void media.value?.play().catch(blocked)
}
function frameError() {
  state.value = 'error'
  error.value = '监控平台页面无法加载，请检查地址与嵌入权限'
}
watch(
  [media, () => props.preview, () => JSON.stringify(settings.value), restart],
  (_, __, onCleanup) => {
    state.value = 'idle'
    error.value = ''
    retry.value = 0
    if (!enabled.value) return
    state.value = 'loading'
    if (protocol.value === 'iframe') return
    const element = media.value
    if (!element) return
    const config = { ...settings.value }
    let active = true,
      generation = 0,
      timer: ReturnType<typeof setTimeout> | undefined
    let disposeAttempt = () => {}
    let audioFallback = settings.value.videoOnly
    onCleanup(() => {
      active = false
      generation++
      clearTimeout(timer)
      disposeAttempt()
    })
    const start = async () => {
      const id = ++generation
      disposeAttempt()
      if (!active) return
      state.value = config.autoplay ? 'loading' : 'paused'
      error.value = ''
      let hls: Hls | undefined
      let ownsMedia = false
      const disposers: Array<() => void> = []
      const handlers: Array<() => void> = []
      const live = () => active && id === generation
      const listen = (event: string, handler: () => void) => {
        const guarded = () => {
          if (live()) handler()
        }
        element.addEventListener(event, guarded)
        handlers.push(() => element.removeEventListener(event, guarded))
      }
      disposeAttempt = () => {
        handlers.splice(0).forEach((remove) => remove())
        disposers.splice(0).forEach((dispose) => dispose())
        hls?.destroy()
        hls = undefined
        element.pause()
        if (element.srcObject instanceof MediaStream)
          element.srcObject.getTracks().forEach((track) => track.stop())
        element.srcObject = null
        element.removeAttribute('src')
        element.load()
      }
      const fail = (message: string) => {
        if (!live()) return
        generation++
        disposeAttempt()
        if (retry.value < config.retryCount) {
          retry.value++
          state.value = 'retrying'
          timer = setTimeout(() => void start(), config.retryDelay * 1000)
        } else {
          error.value = message
          state.value = 'error'
        }
      }
      const play = () => {
        if (live() && config.autoplay)
          void element.play().catch((cause) => {
            if (live()) blocked(cause)
          })
      }
      listen('playing', () => {
        state.value = 'playing'
        error.value = ''
      })
      listen('pause', () => {
        if (state.value === 'playing') state.value = 'paused'
      })
      listen('waiting', () => {
        if (state.value === 'playing') state.value = 'loading'
      })
      listen('ended', () => {
        state.value = 'paused'
      })
      listen('loadedmetadata', () => {
        if (!config.autoplay) state.value = 'paused'
      })
      listen('error', () => {
        if (!ownsMedia) fail('视频无法播放，请检查播放地址、网络或视频格式')
      })
      element.muted = config.muted
      try {
        if (protocol.value === 'hls' && !element.canPlayType('application/vnd.apple.mpegurl')) {
          ownsMedia = true
          const { default: HlsPlayer } = await import('hls.js')
          if (!live()) return
          if (!HlsPlayer.isSupported()) {
            fail('当前浏览器不支持此 HLS 视频，请使用支持的视频地址')
            return
          }
          hls = new HlsPlayer({
            lowLatencyMode: true,
            maxBufferLength: 15,
            backBufferLength: 10,
            manifestLoadPolicy: {
              default: {
                maxTimeToFirstByteMs: 10000,
                maxLoadTimeMs: 15000,
                timeoutRetry: null,
                errorRetry: null,
              },
            },
          })
          hls.on(HlsPlayer.Events.MANIFEST_PARSED, play)
          hls.on(HlsPlayer.Events.ERROR, (_, details) => {
            if (details.fatal) fail('视频流连接中断，请检查视频平台、网络和跨域设置')
          })
          hls.attachMedia(element)
          hls.loadSource(config.source)
        } else if (protocol.value === 'http-flv' || protocol.value === 'ws-flv') {
          ownsMedia = true
          const { default: mpegts } = await import('mpegts.js')
          if (!live()) return
          if (!mpegts.isSupported()) {
            fail('当前浏览器不支持 FLV 播放')
            return
          }
          mpegts.LoggingControl.enableAll = false
          const player = mpegts.createPlayer(
            {
              type: 'flv',
              isLive: true,
              url: config.source,
              ...(audioFallback ? { hasAudio: false } : {}),
            },
            {
              enableWorker: false,
              lazyLoad: false,
              enableStashBuffer: false,
              autoCleanupSourceBuffer: true,
            },
          )
          disposers.push(() => player.destroy())
          let queued = false
          player.on(mpegts.Events.ERROR, (_type: string, detail: string, info: unknown) => {
            if (!live() || queued) return
            if (
              !audioFallback &&
              detail === mpegts.ErrorDetails.MEDIA_CODEC_UNSUPPORTED &&
              typeof info === 'string' &&
              /unsupported audio codec/i.test(info)
            ) {
              queued = true
              audioFallback = true
              void Promise.resolve().then(() => {
                if (live()) void start()
              })
              return
            }
            fail(
              detail === mpegts.ErrorDetails.MEDIA_CODEC_UNSUPPORTED
                ? '当前视频编码不受浏览器支持，请检查后台摄像头编码'
                : 'FLV 视频连接或解码失败，请检查后台媒体地址和网络',
            )
          })
          player.attachMediaElement(element)
          player.load()
          play()
        } else if (protocol.value === 'webrtc') {
          ownsMedia = true
          const peer = new RTCPeerConnection(),
            controller = new AbortController(),
            received = new MediaStream()
          const timeout = setTimeout(() => controller.abort(), 15000)
          disposers.push(() => {
            clearTimeout(timeout)
            controller.abort()
            peer.close()
            received.getTracks().forEach((track) => track.stop())
          })
          peer.addTransceiver('video', { direction: 'recvonly' })
          peer.addTransceiver('audio', { direction: 'recvonly' })
          peer.ontrack = (event) => {
            if (live()) {
              received.addTrack(event.track)
              element.srcObject = event.streams[0] || received
              play()
            }
          }
          peer.onconnectionstatechange = () => {
            if (live() && peer.connectionState === 'failed')
              fail('WebRTC 连接失败，请检查后台媒体端口和网络')
          }
          await peer.setLocalDescription(await peer.createOffer())
          if (!live()) return
          const response = await fetch(config.source, {
            method: 'POST',
            body: peer.localDescription!.sdp,
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            credentials: 'omit',
            referrerPolicy: 'no-referrer',
            signal: controller.signal,
          })
          if (!live()) return
          if (!response.ok) throw new Error('WebRTC signaling failed')
          const answer = await response.json()
          if (!live()) return
          if (answer.code !== 0 || answer.type !== 'answer' || typeof answer.sdp !== 'string')
            throw new Error('Invalid WebRTC answer')
          await peer.setRemoteDescription({ type: 'answer', sdp: answer.sdp })
          clearTimeout(timeout)
        } else {
          element.src = config.source
          element.load()
          play()
        }
      } catch {
        fail('视频初始化失败，请检查播放地址或重试')
      }
    }
    void start()
  },
  { immediate: true, flush: 'post' },
)
</script>
<template>
  <div class="monitor-video" :data-playback-state="state">
    <header class="monitor-video-header">
      <AppIcon name="monitor" :size="16" /><strong>{{ config.title || '监控视频' }}</strong
      ><span
        class="video-state"
        :class="{
          'is-playing': state === 'playing',
          'is-error': state === 'error' || !!lease.error.value || mixed,
        }"
        ><i />{{ status }}</span
      ><button
        v-if="preview && configured"
        type="button"
        aria-label="重新连接视频"
        title="重新连接"
        @click="restart++"
      >
        <AppIcon name="reset" :size="14" />
      </button>
    </header>
    <div class="monitor-video-screen">
      <video
        v-if="enabled && protocol !== 'iframe'"
        ref="media"
        :autoplay="settings.autoplay"
        :muted="settings.muted"
        :controls="settings.controls"
        :poster="settings.poster || undefined"
        :style="{ objectFit: settings.fit }"
        playsinline
        preload="none"
        :aria-label="config.title || '监控视频'"
      />
      <iframe
        v-else-if="enabled"
        :key="restart + '-' + settings.source"
        :src="settings.source"
        :title="config.title || '监控平台视频'"
        sandbox="allow-scripts allow-same-origin allow-forms allow-presentation"
        allow="autoplay; fullscreen; picture-in-picture"
        allowfullscreen
        referrerpolicy="no-referrer"
        @load="state = 'ready'"
        @error="frameError"
      />
      <img
        v-if="!preview && settings.poster"
        class="video-design-poster"
        :src="settings.poster"
        alt="视频封面"
        :style="{ objectFit: settings.fit }"
      />
      <div v-if="!preview || !configured || mixed" class="video-placeholder">
        <span class="video-placeholder-icon"><AppIcon name="monitor" :size="33" /></span>
        <strong>{{
          mixed && preview ? '请使用 HTTPS 播放地址' : !configured ? '监控视频' : '进入预览后播放'
        }}</strong>
        <span>{{
          !configured
            ? configuration.sourceKind === 'gb'
              ? '在右侧选择国标设备与通道'
              : configuration.sourceKind === 'rtsp'
              ? '在右侧填写第三方 RTSP 流参数'
              : '在右侧粘贴视频地址，接入监控画面'
            : !preview
            ? configuration.sourceKind === 'gb'
              ? configuration.channelName || '国标通道已配置'
              : configuration.sourceKind === 'rtsp'
              ? '第三方 RTSP 来源已配置'
              : protocol === 'iframe'
              ? '监控平台页面已配置'
              : '视频地址已配置'
            : '当前页面使用 HTTPS，请检查视频平台播放地址'
        }}</span>
        <small v-if="!preview">国标设备 · RTSP · 监控视频</small>
      </div>
      <div
        v-else-if="state === 'error' || lease.error.value"
        class="video-placeholder is-error"
        role="alert"
      >
        <AppIcon name="monitor" :size="30" /><strong>视频暂时无法播放</strong
        ><span>{{ lease.error.value || error }}</span
        ><button type="button" @click="restart++">重新连接</button>
      </div>
      <div
        v-else-if="state === 'blocked' || (state === 'paused' && !settings.controls)"
        class="video-play-overlay"
      >
        <button type="button" aria-label="播放监控视频" @click="manualPlay">
          <AppIcon name="play" :size="24" /></button
        ><span>点击播放</span>
      </div>
      <div
        v-else-if="lease.pending.value || (enabled && ['loading', 'retrying'].includes(state))"
        class="video-loading"
        role="status"
      >
        <i /><span>{{
          lease.pending.value
            ? '正在申请后台播放…'
            : state === 'retrying'
            ? `连接中断，正在重试 ${retry}/${settings.retryCount}`
            : '正在连接视频…'
        }}</span>
      </div>
      <div
        v-if="preview && lease.notice.value"
        class="video-session-notice"
        role="status"
      >
        {{ lease.notice.value }}
      </div>
    </div>
  </div>
</template>
<style scoped>
.video-session-notice {
  position: absolute;
  left: 10px;
  right: 10px;
  bottom: 42px;
  padding: 6px 9px;
  background: #18283ddd;
  border: 1px solid #41516b;
  color: #e2ca91;
  font-size: 10px;
  border-radius: 4px;
  line-height: 1.6;
  pointer-events: none;
}
.monitor-video {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  overflow: hidden;
  border-radius: 7px;
  background: #0c1421;
  color: #d4deed;
}
.monitor-video-header {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 12px 14px;
  min-height: 44px;
  background: #121e2f;
  border-bottom: 1px solid #28384f;
  flex-shrink: 0;
}
.monitor-video-header > svg {
  color: #8ea8cf;
}
.monitor-video-header > strong {
  flex: 1;
  font-size: 13px;
  font-weight: 500;
  min-width: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.video-state {
  display: flex;
  align-items: center;
  gap: 5px;
  color: #8b9bb3;
  font-size: 10px;
  white-space: nowrap;
}
.video-state > i {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: #6d7e95;
}
.video-state.is-playing {
  color: #57cfac;
}
.video-state.is-playing > i {
  background: #37c99b;
  box-shadow: 0 0 7px #37c99b55;
}
.video-state.is-error {
  color: #f09a9a;
}
.video-state.is-error > i {
  background: #df7070;
}
.monitor-video-header > button {
  display: grid;
  place-items: center;
  padding: 3px;
  border: 0;
  color: #90a5c2;
  background: transparent;
  border-radius: 3px;
}
.monitor-video-header > button:hover {
  color: #d7e5ff;
  background: #253651;
}
.monitor-video-screen {
  position: relative;
  flex: 1;
  min-height: 0;
  overflow: hidden;
  background: #080f1b;
}
.monitor-video-screen > video,
.monitor-video-screen > iframe,
.video-design-poster {
  display: block;
  width: 100%;
  height: 100%;
  border: 0;
  background: #080f1b;
}
.video-design-poster {
  position: absolute;
  inset: 0;
  opacity: 0.4;
}
.video-placeholder {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  padding: 20px;
  text-align: center;
  background: radial-gradient(ellipse at center, #15274088, transparent 75%);
}
.video-placeholder-icon {
  width: 64px;
  height: 56px;
  display: grid;
  place-items: center;
  background: #1c3150;
  border: 1px solid #334d70;
  border-radius: 11px;
  color: #8caedb;
  margin-bottom: 5px;
}
.video-placeholder > strong {
  font-size: 14px;
  font-weight: 500;
  color: #cbd8ec;
}
.video-placeholder > span:not(.video-placeholder-icon) {
  font-size: 11px;
  line-height: 1.7;
  color: #7f94b1;
  max-width: 300px;
}
.video-placeholder > small {
  font-size: 10px;
  letter-spacing: 0.7px;
  color: #536d90;
  margin-top: 5px;
}
.video-placeholder.is-error {
  background: #0b1423;
}
.is-error > svg {
  color: #c87979;
}
.video-placeholder > button {
  color: #b9d3ff;
  background: #1e365a;
  border: 1px solid #395780;
  border-radius: 5px;
  padding: 7px 15px;
  font-size: 11px;
  margin-top: 4px;
}
.video-loading {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 9px;
  pointer-events: none;
  color: #b3c3d9;
  font-size: 11px;
  background: #08101b77;
}
.video-loading > i {
  width: 14px;
  height: 14px;
  border-radius: 50%;
  border: 2px solid #546a8666;
  border-top-color: #83a9e5;
  animation: video-spin 1s linear infinite;
}
.video-play-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  background: #08101b66;
  color: #b7c7dd;
  font-size: 11px;
  pointer-events: none;
}
.video-play-overlay > button {
  pointer-events: auto;
  display: grid;
  place-items: center;
  width: 58px;
  height: 58px;
  border-radius: 50%;
  border: 1px solid #718ab3;
  background: #203759cc;
  color: #e2ecfc;
}
@keyframes video-spin {
  to {
    transform: rotate(360deg);
  }
}
@media (prefers-reduced-motion: reduce) {
  .video-loading > i {
    animation: none;
  }
}
</style>
