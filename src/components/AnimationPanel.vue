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
    props.pen.studioLight ? item.value === 'none'
      : props.pen.type ? ['none', 'flow', 'fluid'].includes(item.value) || (item.value === 'water' && !!props.pen.close)
      : !['flow', 'fluid', 'water'].includes(item.value) && (item.value !== 'fan' || !!props.pen.image),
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
    <p v-if="pen.studioLight" class="muted-description">灯光通过显示状态开关。在“数据”中绑定开关点位，1 / true 开灯，0 / false 关灯。</p>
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
      <div v-if="['pulse', 'bounce', 'shake', 'move'].includes(config.kind) || (config.kind === 'water' && config.waterMode !== 'fall')">
        <label class="field-label">{{
          config.kind === 'pulse' ? '缩放幅度（%）' : config.kind === 'water' ? '波纹幅度（px）' : '移动幅度（px）'
        }}</label>
        <NInputNumber
          :value="config.amplitude"
          :min="1"
          :max="500"
          :input-props="{ 'aria-label': '动画幅度' }"
          @update:value="update({ amplitude: $event ?? 20 })"
        />
      </div>
      <template v-if="config.kind === 'fan'">
        <label class="field-label">启动加速（秒）</label>
        <NInputNumber :value="(config.startup ?? 1600) / 1000" :min="0" :max="10" :step="0.1"
          :input-props="{ 'aria-label': '启动加速时间' }" @update:value="update({ startup: ($event ?? 1.6) * 1000 })" />
        <p class="muted-description">用于独立叶片贴图。宽高控制风口扁率，旋转角度控制风口朝向。</p>
      </template>
      <template v-if="config.kind === 'water'">
        <label class="field-label">水景类型</label>
        <NSelect :value="config.waterMode ?? 'surface'" :options="[{ label: '水面波纹', value: 'surface' }, { label: '叠水 / 瀑布', value: 'fall' }]" @update:value="update({ waterMode: $event })" />
        <p class="muted-description">使用闭合线条圈定水域，动画只在轮廓内绘制；停止后恢复底图水面。</p>
      </template>
      <div v-if="['flow', 'fluid', 'water'].includes(config.kind)" class="color-field">
        <span>流动颜色</span
        ><NColorPicker
          :value="config.color"
          :show-alpha="false"
          :modes="['hex']"
          @complete="update({ color: $event })"
        />
      </div>
      <template v-if="['fan', 'fluid', 'water'].includes(config.kind)">
        <div class="color-field"><span>跟随运行点位</span><NSwitch :value="config.followBinding ?? false" aria-label="动画跟随运行点位" @update:value="update({ followBinding: $event })" /></div>
        <p v-if="config.followBinding" class="muted-description">在“数据”中绑定运行点位；1 / true 运行，0 / false 停止。等待点位时保持静止。</p>
      </template>
      <div class="color-field">
        <span>进入预览自动播放</span
        ><NSwitch
          :value="config.autoPlay"
          :disabled="config.followBinding && ['fan', 'fluid', 'water'].includes(config.kind)"
          aria-label="自动播放动画"
          @update:value="update({ autoPlay: $event })"
        />
      </div>
      <div v-if="['rotate', 'fan', 'move', 'bounce', 'flow', 'fluid', 'water'].includes(config.kind)" class="color-field">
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
