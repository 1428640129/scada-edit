<script setup lang="ts">
import { useUnsavedClose } from '../core/useUnsavedClose'
import { computed, reactive, ref, watch } from 'vue'
import {
  NInput,
  NInputNumber,
  NColorPicker,
  NButton,
  NTabs,
  NTabPane,
  NDropdown,
  NModal,
} from 'naive-ui'
import type { StudioPen } from '../core/types'
import ComponentDataPanel from './ComponentDataPanel.vue'
import AnimationPanel from './AnimationPanel.vue'
import EventPanel from './EventPanel.vue'
import { useProjectStore } from '../stores/project'
import { useDataSourceStore } from '../stores/data-source'
import AppIcon from './AppIcon.vue'
import { useInspectorLayout } from '../core/useInspectorLayout'
import CanvasSettings from './CanvasSettings.vue'
import WidgetProperties from './WidgetProperties.vue'
import type { PageSettings } from '../core/page-settings'

const props = defineProps<{
  pen?: StudioPen
  count: number
  pageName: string
  grid: boolean
  background: string
  preview: boolean
  settings: PageSettings
  backgroundImage?: string
  imageBusy: boolean
  targets: { id: string; label: string }[]
  pages: { id: string; name: string }[]
}>()
const emit = defineEmits<{
  update: [patch: Partial<StudioPen>]
  renamePage: [name: string]
  grid: [value: boolean]
  background: [value: string]
  remove: []
  duplicate: []
  settings: [patch: Partial<PageSettings>]
  image: [file: File]
  clearImage: []
  playAnimation: []
  pauseAnimations: []
  resumeAnimations: []
  stopAnimations: []
}>()
const layout = useInspectorLayout()
const { mode, opened, panel, dialog, dialogStyle, dragging } = layout
const modalContainer = ref<HTMLElement>()
const layoutOptions = computed(() => [
  { key: 'docked', label: '右侧栏', disabled: mode.value === 'docked' },
  { key: 'modal', label: '弹窗', disabled: mode.value === 'modal' },
])
const project = useProjectStore()
const inspectorClose = useUnsavedClose(() => !!project.activePage.localDraft, layout.close, {
  content: '修改尚未保存到后台，关闭后请及时点击顶部“保存”，以免丢失。是否关闭？',
  positiveText: '确认关闭',
})
function closeInspector() {
  // Blur commits fields that apply on change before checking for unsaved work.
  if (document.activeElement instanceof HTMLElement && panel.value?.contains(document.activeElement)) document.activeElement.blur()
  inspectorClose.requestClose()
}
watch(opened, value => { if (!value) inspectorClose.dismiss() })
defineExpose({ show: layout.show })
function dialogKeydown(event: KeyboardEvent) {
  // 弹窗内的按键不触发画布快捷键；Esc 交给模态组件，Ctrl+S 保留项目保存。
  if (
    event.key === 'Escape' ||
    ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's')
  )
    return
  event.stopPropagation()
}
const form = reactive({
  label: '',
  text: '',
  x: 0,
  y: 0,
  width: 0,
  height: 0,
  rotate: 0,
  fontSize: 16,
  lineWidth: 1,
  color: '#7890af',
  textColor: '#334155',
  background: '#ffffff',
})
watch(
  () => props.pen,
  (pen) => {
    Object.assign(form, {
      label: pen?.label ?? '',
      text: pen?.text ?? '',
      x: Math.round(pen?.x ?? 0),
      y: Math.round(pen?.y ?? 0),
      width: Math.round(pen?.width ?? 0),
      height: Math.round(pen?.height ?? 0),
      rotate: pen?.rotate ?? 0,
      fontSize: pen?.fontSize ?? 16,
      lineWidth: pen?.lineWidth ?? 1,
      color: pen?.color ?? '#7890af',
      textColor: pen?.textColor ?? '#334155',
      background: pen?.background ?? '#ffffff',
    })
  },
  { immediate: true },
)
const positions = [
  { key: 'x', label: 'X' },
  { key: 'y', label: 'Y' },
  { key: 'width', label: '宽度' },
  { key: 'height', label: '高度' },
] as const
const colors = [
  { key: 'background', label: '填充颜色' },
  { key: 'color', label: '描边颜色' },
  { key: 'textColor', label: '文字颜色' },
] as const
const dataSource = useDataSourceStore()
</script>

<template>
  <NModal
    :show="mode === 'modal' && opened"
    display-directive="show"
    transform-origin="center"
    @update:show="!$event && closeInspector()"
  >
    <div
      ref="dialog"
      class="inspector-dialog-host"
      :style="dialogStyle"
      role="dialog"
      aria-modal="true"
      aria-labelledby="inspector-title"
      tabindex="-1"
      @keydown="dialogKeydown"
      @keyup.stop
    >
      <div ref="modalContainer" class="inspector-dialog-body"></div>
      <div class="inspector-dialog-footer">
        <NButton type="primary" @click="closeInspector">完成</NButton>
      </div>
    </div>
  </NModal>
  <Teleport :to="modalContainer || 'body'" :disabled="mode === 'docked'">
    <aside
      ref="panel"
      v-show="mode === 'docked' || (opened && !!modalContainer)"
      class="inspector"
      :class="{ 'inspector-modal': mode === 'modal' }"
      aria-labelledby="inspector-title"
      tabindex="-1"
    >
      <div
        class="panel-heading inspector-heading"
        :class="{ 'is-dragging': dragging }"
        :title="mode === 'modal' ? '拖动标题栏移动弹窗' : undefined"
        @pointerdown="layout.startDrag"
        @pointermove="layout.moveDrag"
        @pointerup="layout.stopDrag"
        @pointercancel="layout.stopDrag"
        @lostpointercapture="layout.stopDrag"
      >
        <strong id="inspector-title">
          {{ preview ? '运行预览' : '属性设置' }}
        </strong>
        <div class="inspector-heading-actions">
          <NDropdown trigger="click" :options="layoutOptions" @select="layout.setMode">
            <NButton text size="tiny" aria-label="属性面板显示方式" title="选择右侧栏或弹窗">
              <template #icon
                ><AppIcon :name="mode === 'modal' ? 'window' : 'panel-right'" :size="15"
              /></template>
              {{ mode === 'modal' ? '弹窗' : '侧栏' }}
              <AppIcon name="select" :size="12" />
            </NButton>
          </NDropdown>
          <NButton
            v-if="mode === 'modal'"
            quaternary
            size="tiny"
            circle
            aria-label="关闭属性弹窗"
            title="关闭属性弹窗"
            @click="closeInspector"
          >
            <template #icon><AppIcon name="x" :size="15" /></template>
          </NButton>
        </div>
      </div>
      <div v-if="preview" class="preview-explainer">
        <div class="empty-symbol"><AppIcon name="monitor" :size="30" /></div>
        <h3>正在预览画布</h3>
        <p>可操作控件、查看实时数据和触发事件，动画按配置播放。退出后恢复设计默认值。</p>
        <div class="preview-animation-actions">
          <NButton size="small" @click="emit('pauseAnimations')">暂停动画</NButton
          ><NButton size="small" @click="emit('resumeAnimations')">继续动画</NButton
          ><NButton size="small" @click="emit('stopAnimations')">停止动画</NButton>
        </div>
        <span class="soft-tag">{{
          dataSource.config.mode === 'demo'
            ? '模拟数据 · 每 1.5 秒刷新'
            : 'MQTT · ' + dataSource.statusText
        }}</span>
      </div>
      <NTabs v-else type="line" justify-content="space-evenly" animated class="property-tabs">
        <NTabPane name="style">
          <template #tab
            ><span class="property-tab-label"
              ><AppIcon name="sliders" :size="14" />设计</span
            ></template
          >
          <template v-if="pen">
            <section class="property-section">
              <div class="section-label">
                {{ count > 1 ? `已选 ${count} 个 · 编辑首个图形` : '图形信息' }}
              </div>
              <label class="field-label">组件名称</label
              ><NInput
                v-model:value="form.label"
                :input-props="{ 'aria-label': '组件名称' }"
                @change="emit('update', { label: form.label })"
              />
              <template v-if="!pen.widget"
                ><label class="field-label">显示文本</label
                ><NInput
                  v-model:value="form.text"
                  type="textarea"
                  :autosize="{ minRows: 2, maxRows: 4 }"
                  :input-props="{ 'aria-label': '显示文本' }"
                  @change="emit('update', { text: form.text })"
              /></template>
            </section>
            <WidgetProperties
              v-if="pen.widget"
              :key="pen.id"
              :widget="pen.widget"
              :pages="pages"
              @update="emit('update', { widget: $event })"
            />
            <section class="property-section">
              <div class="section-label">位置与尺寸 <span>px</span></div>
              <div class="field-grid">
                <div v-for="field in positions" :key="field.key">
                  <label class="field-label">{{ field.label }}</label
                  ><NInputNumber
                    v-model:value="form[field.key]"
                    :input-props="{ 'aria-label': field.label }"
                    :show-button="false"
                    :min="field.key === 'width' || field.key === 'height' ? 1 : undefined"
                    @blur="emit('update', { [field.key]: form[field.key] ?? 0 })"
                  />
                </div>
              </div>
              <div class="field-grid">
                <div>
                  <label class="field-label">旋转角度</label
                  ><NInputNumber
                    v-model:value="form.rotate"
                    :input-props="{ 'aria-label': '旋转角度' }"
                    :show-button="false"
                    @blur="emit('update', { rotate: form.rotate ?? 0 })"
                  />
                </div>
                <div>
                  <label class="field-label">字号</label
                  ><NInputNumber
                    v-model:value="form.fontSize"
                    :input-props="{ 'aria-label': '字号' }"
                    :min="8"
                    :max="160"
                    :show-button="false"
                    @blur="emit('update', { fontSize: form.fontSize ?? 16 })"
                  />
                </div>
              </div>
            </section>
            <section v-if="!pen.widget" class="property-section">
              <div class="section-label">外观</div>
              <div v-for="field in colors" :key="field.key" class="color-field">
                <span>{{ field.label }}</span
                ><NColorPicker
                  v-model:value="form[field.key]"
                  :aria-label="field.label"
                  :show-alpha="false"
                  :modes="['hex']"
                  @complete="(value) => emit('update', { [field.key]: value })"
                />
              </div>
              <div class="color-field">
                <span>描边宽度</span
                ><NInputNumber
                  v-model:value="form.lineWidth"
                  :input-props="{ 'aria-label': '描边宽度' }"
                  :min="0"
                  :max="30"
                  @blur="emit('update', { lineWidth: form.lineWidth ?? 1 })"
                />
              </div>
            </section>
            <section class="property-section property-actions">
              <NButton secondary @click="emit('duplicate')"
                ><template #icon><AppIcon name="copy" :size="15" /></template>复制</NButton
              ><NButton secondary type="error" @click="emit('remove')"
                ><template #icon><AppIcon name="trash" :size="15" /></template>删除</NButton
              >
            </section>
          </template>
          <CanvasSettings
            v-else
            :settings="settings"
            :page-name="pageName"
            :grid="grid"
            :background="background"
            :background-image="backgroundImage"
            :image-busy="imageBusy"
            @settings="(patch) => emit('settings', patch)"
            @rename="(value) => emit('renamePage', value)"
            @grid="(value) => emit('grid', value)"
            @background="(value) => emit('background', value)"
            @image="(file) => emit('image', file)"
            @clear-image="emit('clearImage')"
          />
        </NTabPane>
        <NTabPane name="animation">
          <template #tab
            ><span class="property-tab-label"
              ><AppIcon name="animation" :size="14" />动画</span
            ></template
          >
          <AnimationPanel
            v-if="pen"
            :pen="pen"
            @update="emit('update', { studioAnimation: $event })"
            @play="emit('playAnimation')"
          />
          <div v-else class="selection-hint">
            <AppIcon name="animation" :size="27" /><strong>选择需要设置动画的组件</strong>
            <p>图形和控件支持进入、强调与状态动效。</p>
          </div>
        </NTabPane>
        <NTabPane name="binding">
          <template #tab
            ><span class="property-tab-label"
              ><AppIcon name="database" :size="14" />数据</span
            ></template
          >
          <ComponentDataPanel
            v-if="pen"
            :key="pen.id"
            :pen="pen"
            :pages="pages"
            @update="emit('update', $event)"
          />
          <div v-else class="selection-hint">
            <AppIcon name="database" :size="27" /><strong>选择需要配置数据的组件</strong>
            <p>支持点位绑定、控件默认值、表格和图表数据。</p>
          </div>
        </NTabPane>
        <NTabPane name="events">
          <template #tab
            ><span class="property-tab-label"
              ><AppIcon name="event" :size="14" />事件</span
            ></template
          >
          <EventPanel
            v-if="pen"
            :key="pen.id"
            :pen="pen"
            :targets="targets"
            :pages="pages"
            @update="emit('update', { studioEvents: $event })"
          />
          <div v-else class="selection-hint">
            <AppIcon name="event" :size="27" /><strong>选择需要添加事件的组件</strong>
            <p>配置触发方式、执行动作和联动目标。</p>
          </div>
        </NTabPane>
      </NTabs>
    </aside>
  </Teleport>
</template>
