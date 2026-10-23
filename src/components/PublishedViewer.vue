<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import AppIcon from './AppIcon.vue'

const closeButton = ref<HTMLButtonElement>()
const src = ref('')
const fullscreen = ref(false), pending = ref(false)
let returnFocus: HTMLElement | null = null
let generation = 0

async function enterFullscreen() {
  const target = document.documentElement
  if (!src.value || pending.value || document.fullscreenElement === target) return
  pending.value = true
  try {
    // The root already exists and is visible: no Vue tick, iframe load or
    // navigation may intervene between the user click and this native call.
    await target.requestFullscreen()
    fullscreen.value = document.fullscreenElement === target
  } catch { /* Keep the full-window viewer when browser policy rejects fullscreen. */ }
  finally { pending.value = false }
}
async function open(url: string) {
  const address = new URL(url, location.origin)
  if (!['http:', 'https:'].includes(address.protocol) || address.username || address.password) return
  returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
  const current = ++generation
  src.value = address.href
  const entering = enterFullscreen()
  void nextTick(() => { if (current === generation) closeButton.value?.focus() })
  await entering
  if (current !== generation && document.fullscreenElement === document.documentElement) void document.exitFullscreen().catch(() => {})
}
function close() {
  generation++
  src.value = '' // Destroy the published frame and release video/data subscriptions.
  fullscreen.value = false
  if (document.fullscreenElement === document.documentElement) void document.exitFullscreen().catch(() => {})
  returnFocus?.focus()
  returnFocus = null
}
function fullscreenChange() {
  if (!src.value) return
  const owned = document.fullscreenElement === document.documentElement
  if (fullscreen.value && !owned) close()
  fullscreen.value = owned
}
function keydown(event: KeyboardEvent) {
  if (src.value && event.key === 'Escape') { event.preventDefault(); close() }
}
onMounted(() => document.addEventListener('fullscreenchange', fullscreenChange))
onBeforeUnmount(() => { document.removeEventListener('fullscreenchange', fullscreenChange); close() })
defineExpose({ open })
</script>

<template>
  <Teleport to="body">
    <div v-show="src" class="published-viewer" role="dialog" aria-label="发布页面" aria-modal="true" data-testid="published-viewer" @keydown="keydown">
      <iframe v-if="src" :src="src" title="发布系统" allow="autoplay; fullscreen; picture-in-picture" allowfullscreen referrerpolicy="no-referrer" />
      <div class="viewer-actions">
        <button v-if="!fullscreen && !pending" aria-label="全屏查看页面" title="全屏" @click="enterFullscreen"><AppIcon name="fullscreen" :size="17" /></button>
        <button ref="closeButton" aria-label="返回编辑器" title="返回编辑器（Esc）" @click="close"><AppIcon name="back" :size="17" /></button>
      </div>
    </div>
  </Teleport>
</template>

<style scoped>
.published-viewer { position: fixed; inset: 0; z-index: 3000; width: 100vw; height: 100dvh; background: #f3f5f8; }
.published-viewer:fullscreen { width: 100vw; height: 100vh; }
iframe { display: block; width: 100%; height: 100%; border: 0; }
.viewer-actions { position: absolute; top: 12px; right: 12px; display: flex; gap: 6px; opacity: .3; }
.viewer-actions:hover, .viewer-actions:focus-within { opacity: 1; }
button { width: 30px; height: 30px; display: grid; place-items: center; padding: 0; border: 1px solid #dce2ed; border-radius: 6px; background: #fffffff0; color: #42516b; cursor: pointer; }
</style>
