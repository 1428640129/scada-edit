<script setup lang="ts">
import { computed } from 'vue'
import { NSelect, NInputNumber, NSwitch, NColorPicker, NButton } from 'naive-ui'
import {
  animationOptions,
  defaultAnimation,
  parseAnimation,
  type AnimationConfig,
} from '../core/behaviors'
import type { StudioPen } from '../core/types'
import AppIcon from './AppIcon.vue'
const props = defineProps<{ pen: StudioPen }>()
const emit = defineEmits<{ update: [animation: AnimationConfig]; play: [] }>()
const config = computed(() => props.pen.studioAnimation ?? defaultAnimation)
const choices = computed(() =>
  animationOptions.filter((item) =>
    props.pen.type ? ['none', 'flow'].includes(item.value) : item.value !== 'flow',
  ),
)
function update(patch: Partial<AnimationConfig>) {
  emit('update', parseAnimation({ ...config.value, ...patch }))
}
</script>
<template>
  <section class="property-section behavior-panel">
    <div class="section-label">动画配置 <AppIcon name="animation" :size="16" /></div>
    <label class="field-label">动画效果</label>
    <NSelect
      :value="config.kind"
      :options="choices"
      data-testid="animation-kind"
      @update:value="update({ kind: $event })"
    />
    <template v-if="config.kind !== 'none'">
      <div class="field-grid">
        <div>
          <label class="field-label">时长（秒）</label
          ><NInputNumber
            :value="config.duration / 1000"
            :min="0.1"
            :max="60"
            :step="0.1"
            :input-props="{ 'aria-label': '动画时长' }"
            @update:value="update({ duration: ($event ?? 2) * 1000 })"
          />
        </div>
        <div>
          <label class="field-label">循环次数</label
          ><NInputNumber
            :value="config.cycles"
            :min="0"
            :max="1000"
            :precision="0"
            :input-props="{ 'aria-label': '循环次数' }"
            @update:value="update({ cycles: $event ?? 0 })"
          />
        </div>
      </div>
      <p class="muted-description">循环次数为 0 时持续播放。</p>
      <div v-if="['pulse', 'bounce', 'shake', 'move'].includes(config.kind)">
        <label class="field-label">{{
          config.kind === 'pulse' ? '缩放幅度（%）' : '移动幅度（px）'
        }}</label>
        <NInputNumber
          :value="config.amplitude"
          :min="1"
          :max="500"
          :input-props="{ 'aria-label': '动画幅度' }"
          @update:value="update({ amplitude: $event ?? 20 })"
        />
      </div>
      <div v-if="config.kind === 'flow'" class="color-field">
        <span>流动颜色</span
        ><NColorPicker
          :value="config.color"
          :show-alpha="false"
          :modes="['hex']"
          @complete="update({ color: $event })"
        />
      </div>
      <div class="color-field">
        <span>进入预览自动播放</span
        ><NSwitch
          :value="config.autoPlay"
          aria-label="自动播放动画"
          @update:value="update({ autoPlay: $event })"
        />
      </div>
      <div v-if="['rotate', 'move', 'bounce', 'flow'].includes(config.kind)" class="color-field">
        <span>反向播放</span
        ><NSwitch
          :value="config.reverse"
          aria-label="反向播放动画"
          @update:value="update({ reverse: $event })"
        />
      </div>
      <NButton type="primary" block class="behavior-play" @click="emit('play')"
        ><template #icon><AppIcon name="play" :size="16" /></template>播放预览</NButton
      >
    </template>
    <p class="muted-description">可在“事件”中控制动画播放、暂停和停止。退出预览恢复设计状态。</p>
  </section>
</template>
