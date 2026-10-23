<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import {
  NInput,
  NInputNumber,
  NSelect,
  NColorPicker,
  NSwitch,
  NButton,
  NRadioGroup,
  NRadio,
  NCollapse,
  NCollapseItem,
} from 'naive-ui'
import type { PageSettings } from '../core/page-settings'
import AppIcon from './AppIcon.vue'

const props = defineProps<{
  settings: PageSettings
  pageName: string
  background: string
  backgroundImage?: string
  grid: boolean
  imageBusy: boolean
}>()
const emit = defineEmits<{
  settings: [patch: Partial<PageSettings>]
  rename: [name: string]
  background: [value: string]
  grid: [value: boolean]
  image: [file: File]
  clearImage: []
}>()
const dimensions = reactive({ width: props.settings.width, height: props.settings.height })
watch(
  () => props.settings,
  (s) => Object.assign(dimensions, { width: s.width, height: s.height }),
)
const imageInput = ref<HTMLInputElement>()
const presets = [
  { label: 'HD · 1280 × 720', value: '1280x720' },
  { label: 'Full HD · 1920 × 1080', value: '1920x1080' },
  { label: '2K · 2560 × 1440', value: '2560x1440' },
  { label: '4K · 3840 × 2160', value: '3840x2160' },
  { label: '自定义尺寸', value: 'custom' },
]
const preset = computed(() =>
  presets.some((p) => p.value === `${props.settings.width}x${props.settings.height}`)
    ? `${props.settings.width}x${props.settings.height}`
    : 'custom',
)
function selectSize(value: string) {
  if (value !== 'custom') {
    const [width, height] = value.split('x').map(Number)
    emit('settings', { width, height })
  }
}
function dimension(key: 'width' | 'height') {
  emit('settings', { [key]: dimensions[key] || props.settings[key] })
}
function upload(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (file) emit('image', file)
}
</script>
<template>
  <div class="canvas-settings">
    <section class="property-section">
      <div class="section-label">画布设置 <span>CANVAS</span></div>
      <div class="canvas-settings-grid">
        <div>
          <label class="field-label">画布名称</label
          ><NInput
            :value="pageName"
            :input-props="{ 'aria-label': '画布名称' }"
            @update:value="(value) => emit('rename', value)"
          />
        </div>
        <div>
          <label class="field-label">画布尺寸</label
          ><NSelect
            :value="preset"
            :options="presets"
            data-testid="size-preset"
            @update:value="selectSize"
          />
        </div>
      </div>
      <div class="field-grid">
        <div>
          <label class="field-label">宽度 W</label
          ><NInputNumber
            v-model:value="dimensions.width"
            :min="320"
            :max="7680"
            :show-button="false"
            :input-props="{ 'aria-label': '画布宽度' }"
            @blur="dimension('width')"
          />
        </div>
        <div>
          <label class="field-label">高度 H</label
          ><NInputNumber
            v-model:value="dimensions.height"
            :min="240"
            :max="4320"
            :show-button="false"
            :input-props="{ 'aria-label': '画布高度' }"
            @blur="dimension('height')"
          />
        </div>
      </div>
      <div class="canvas-settings-grid">
        <div>
          <label class="field-label">画布主题</label
          ><NSelect
            :value="settings.followAppearance ? 'auto' : settings.theme"
            :options="[
              { label: '跟随界面', value: 'auto' },
              { label: '浅色', value: 'light' },
              { label: '深色', value: 'dark' },
            ]"
            data-testid="canvas-theme"
            @update:value="
              (value) =>
                emit(
                  'settings',
                  value === 'auto'
                    ? { followAppearance: true }
                    : { theme: value, followAppearance: false },
                )
            "
          />
        </div>
        <div class="color-field">
          <span>背景颜色</span
          ><NColorPicker
            :value="background"
            :show-alpha="false"
            :modes="['hex']"
            @complete="(value) => emit('background', value)"
          />
        </div>
      </div>
      <label class="field-label">背景图片</label>
      <button
        class="background-upload"
        :disabled="imageBusy"
        aria-label="上传背景图片"
        @click="imageInput?.click()"
      >
        <img v-if="backgroundImage" :src="backgroundImage" alt="当前画布背景" /><template v-else
          ><AppIcon name="image" :size="22" /><span>{{
            imageBusy ? '正在读取…' : '点击上传图片'
          }}</span></template
        >
      </button>
      <NButton
        v-if="backgroundImage"
        text
        size="tiny"
        class="remove-background"
        :disabled="imageBusy"
        @click="emit('clearImage')"
        >移除背景图片</NButton
      >
      <div class="upload-hint">PNG / JPG / WebP，单张不超过 2 MB</div>
      <input
        ref="imageInput"
        type="file"
        accept="image/png,image/jpeg,image/webp"
        data-testid="background-input"
        hidden
        @change="upload"
      />
    </section>
    <NCollapse :default-expanded-names="['preview', 'assist']" class="canvas-options">
      <NCollapseItem name="preview" title="预览设置">
        <p class="muted-description">发布预览直接显示画布，页面切换可使用画布中的菜单组件。</p>
        <label class="field-label">发布页面适配</label>
        <NRadioGroup :value="settings.publishedFit" name="publishedFit" class="fit-radios"
          @update:value="(value) => emit('settings', { publishedFit: value })">
          <NRadio value="contain">等比例适屏</NRadio>
          <NRadio value="follow">使用下方缩放方式</NRadio>
        </NRadioGroup>
        <p class="muted-description">整张画布等比例缩放，保持图片、模型和管道的拼接关系；窗口比例不同时会留边。</p>
        <label class="field-label">缩放方式</label
        ><NRadioGroup
          :value="settings.previewFit"
          name="previewFit"
          class="fit-radios"
          @update:value="(value) => emit('settings', { previewFit: value })"
          ><NRadio value="contain">自动适屏</NRadio><NRadio value="width">宽度铺满</NRadio
          ><NRadio value="height">高度铺满</NRadio
          ><NRadio value="original">原始尺寸</NRadio></NRadioGroup
        >
        <div class="canvas-settings-grid">
          <div class="color-field">
            <span>允许移动画布</span
            ><NSwitch
              :value="settings.previewPan"
              aria-label="预览允许移动"
              @update:value="(value) => emit('settings', { previewPan: value })"
            />
          </div>
          <div class="color-field">
            <span>允许缩放画布</span
            ><NSwitch
              :value="settings.previewZoom"
              aria-label="预览允许缩放"
              @update:value="(value) => emit('settings', { previewZoom: value })"
            />
          </div>
        </div>
      </NCollapseItem>
      <NCollapseItem name="assist" title="辅助设置">
        <div class="canvas-settings-grid">
          <div class="color-field">
            <span>显示标尺</span
            ><NSwitch
              :value="settings.ruler"
              aria-label="显示标尺"
              @update:value="(value) => emit('settings', { ruler: value })"
            />
          </div>
          <div class="color-field">
            <span>显示网格</span
            ><NSwitch
              :value="grid"
              aria-label="显示网格"
              @update:value="(value) => emit('grid', value)"
            />
          </div>
          <div class="color-field">
            <span>网格间距</span
            ><NInputNumber
              :value="settings.gridSize"
              :min="5"
              :max="100"
              :input-props="{ 'aria-label': '网格间距' }"
              @update:value="
                (value) => {
                  if (value) emit('settings', { gridSize: value })
                }
              "
            />
          </div>
          <div class="color-field">
            <span>对齐网格</span
            ><NSwitch
              :value="settings.snapToGrid"
              aria-label="对齐网格"
              @update:value="(value) => emit('settings', { snapToGrid: value })"
            />
          </div>
        </div>
      </NCollapseItem>
    </NCollapse>
  </div>
</template>
