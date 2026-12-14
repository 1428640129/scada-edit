<script setup lang="ts">
import { useDraftClose } from '../core/useUnsavedClose'
import { computed, reactive, ref, watch } from 'vue'
import {
  NInput,
  NInputNumber,
  NSelect,
  NSwitch,
  NButton,
  NColorPicker,
  NModal,
  NDatePicker,
  NTimePicker,
  useMessage,
} from 'naive-ui'
import { parseWidget, chartOptions, type WidgetConfig } from '../core/widgets'
import VideoProperties from './VideoProperties.vue'
import MenuProperties from './MenuProperties.vue'
import TableProperties from './TableProperties.vue'
import CardProperties from './CardProperties.vue'
import { modelCatalog, chillerParts, createModelSettings, type ModelSettings } from '../core/model-catalog'
import { realisticModelKinds, realisticSceneCapabilities } from '../core/realistic-scene-catalog'
const props = defineProps<{ widget: WidgetConfig; pages?: { id: string; name: string }[] }>()
const emit = defineEmits<{ update: [widget: WidgetConfig] }>()
const message = useMessage()
const form = reactive(structuredClone(props.widget))
const defaultText = computed({
  get: () => String(form.value),
  set: (value) => {
    form.value = value
  },
})
const error = ref('')
const showData = ref(false)
const draft = ref('')
const dataClose = useDraftClose(() => showData.value, () => draft.value, () => { showData.value = false })
watch(
  () => props.widget,
  (widget) => {
    Object.assign(form, structuredClone(widget))
  },
  { deep: true },
)
const hasOptions = computed(() =>
  ['select', 'multiselect', 'radio', 'checkbox', 'list'].includes(form.kind),
)
const hasValue = computed(
  () =>
    !['menu', 'video', 'model3d', 'card', 'tabs', 'table', 'list', 'button'].includes(form.kind) &&
    (form.kind !== 'chart' || form.chartKind.includes('gauge')),
)
const hasRange = computed(
  () =>
    ['number', 'slider'].includes(form.kind) ||
    (form.kind === 'chart' && form.chartKind.includes('gauge')),
)
const numeric = computed(() =>
  ['number', 'slider', 'progress', 'statistic', 'chart'].includes(form.kind),
)
const dataTitle = computed(() =>
  form.kind === 'chart'
    ? '图表数据'
    : form.kind === 'table'
    ? '表格数据'
    : form.kind === 'tabs'
    ? '选项卡内容'
    : '选项数据',
)
const dataHint = computed(() =>
  form.kind === 'chart'
    ? 'categories 为分类，series 为数列；散点使用 points，关系图与桑基图使用 nodes / links。只修改所需字段即可。'
    : form.kind === 'table'
    ? 'columns 定义表头和字段 key；rows 中每个对象是一行，字段名与 columns 的 key 对应。'
    : form.kind === 'tabs'
    ? '每一项包含唯一 key、选项卡 label 和对应的文本 content。'
    : '每一项包含显示文字 label 和唯一标识 value。',
)
function commit(patch: Partial<WidgetConfig>) {
  try {
    const widget = parseWidget({ ...props.widget, ...patch })
    error.value = ''
    emit('update', widget)
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '配置格式不正确'
  }
}
function updateModel(patch: Partial<ModelSettings>) {
  commit({ model: { ...(props.widget.model ?? createModelSettings()), ...patch } })
}
function openData() {
  error.value = ''
  const data =
    form.kind === 'chart'
      ? form.chartData
      : form.kind === 'table'
      ? {
          columns: form.columns,
          rows: form.rows,
          tableCells: form.tableCells,
          tablePointMode: form.tablePointMode,
        }
      : form.kind === 'tabs'
      ? form.tabs
      : form.options
  draft.value = JSON.stringify(data, null, 2)
  showData.value = true
}
function applyData() {
  try {
    const data: unknown = JSON.parse(draft.value)
    const patch =
      form.kind === 'chart'
        ? { chartData: data }
        : form.kind === 'table'
        ? data
        : form.kind === 'tabs'
        ? { tabs: data }
        : { options: data }
    if (!patch || typeof patch !== 'object' || Array.isArray(patch))
      throw new Error('配置必须是对象')
    const widget = parseWidget({ ...props.widget, ...patch })
    emit('update', widget)
    error.value = ''
    showData.value = false
    message.success('应用成功')
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'JSON 格式不正确'
  }
}
</script>
<template>
  <section class="property-section widget-properties">
    <div class="section-label">组件配置</div>
    <label class="field-label">标题</label>
    <NInput
      v-model:value="form.title"
      :input-props="{ 'aria-label': '组件标题' }"
      @change="commit({ title: form.title })"
    />
    <label class="field-label">组件主题</label>
    <NSelect
      :value="form.theme"
      :options="[
        { label: '跟随画布', value: 'canvas' },
        { label: '浅色', value: 'light' },
        { label: '深色', value: 'dark' },
      ]"
      @update:value="commit({ theme: $event })"
    />
    <MenuProperties v-if="form.kind === 'menu'" :widget="widget" :pages="pages" @update="emit('update', $event)" />
    <VideoProperties
      v-if="form.kind === 'video'"
      :widget="widget"
      embedded
      @update="emit('update', $event)"
    />
    <template v-if="form.kind === 'model3d' && form.model">
      <label class="field-label">模型类型</label>
      <NSelect
        :value="form.model.kind"
        :options="modelCatalog.map((m) => ({ label: m.name, value: m.kind }))"
        @update:value="updateModel(createModelSettings($event))"
      />
      <label class="field-label">默认视角</label>
      <NSelect
        :value="form.model.view"
        :options="[
          { label: '透视', value: 'perspective' },
          { label: '正面', value: 'front' },
          { label: '俯视', value: 'top' },
        ]"
        @update:value="updateModel({ view: $event })"
      />
      <div class="color-field">
        <span>预览自动旋转</span
        ><NSwitch
          :value="form.model.autoRotate"
          aria-label="自动旋转模型"
          @update:value="updateModel({ autoRotate: $event })"
        />
      </div>
      <div class="color-field">
        <span>地面网格</span
        ><NSwitch
          :value="form.model.showGrid"
          aria-label="模型地面网格"
          @update:value="updateModel({ showGrid: $event })"
        />
      </div>
      <template v-if="form.model.kind === 'chiller-plant'">
        <label class="field-label">展示部件</label>
        <NSelect :value="form.model.part ?? 'plant'" :options="[...chillerParts]" @update:value="updateModel({ part: $event })" />
        <p class="field-hint">可分别添加同风格设备，独立摆放、调整大小和导出。</p>
        <div class="color-field">
          <span>冷站运行</span>
          <NSwitch :value="form.model.processRunning ?? true" aria-label="冷站运行" @update:value="updateModel({ processRunning: $event })" />
        </div>
        <label class="field-label">冷站运行速度</label>
        <NInputNumber :value="form.model.processSpeed ?? 1" :min="0.1" :max="3" :step="0.1" :input-props="{ 'aria-label': '冷站运行速度' }" @update:value="updateModel({ processSpeed: $event ?? 1 })" />
        <div class="color-field">
          <span>反向流动</span>
          <NSwitch :value="form.model.flowReverse ?? false" aria-label="冷站反向流动" @update:value="updateModel({ flowReverse: $event })" />
        </div>
        <p class="field-hint">预览时叶轮缓启动，蓝色供水与青色回水呈相反方向流动。拖动旋转，滚轮缩放。</p>
      </template>
      <template v-if="(realisticModelKinds as readonly string[]).includes(form.model.kind) || form.model.kind.startsWith('environment-')">
        <div v-if="realisticSceneCapabilities(form.model.kind).process" class="color-field"><span>{{form.model.kind==='environment-electrical'?'柜组送电':'设备运行'}}</span><NSwitch :value="form.model.processRunning ?? false" :aria-label="form.model.kind==='environment-electrical'?'变配电室默认送电':'写实场景设备运行'" @update:value="updateModel({processRunning:$event})" /></div>
        <div v-if="realisticSceneCapabilities(form.model.kind).water" class="color-field"><span>水景流动</span><NSwitch :value="form.model.sceneWaterRunning ?? true" aria-label="写实场景水景流动" @update:value="updateModel({sceneWaterRunning:$event})" /></div>
          <div class="color-field"><span>场景灯光</span><NSwitch :value="form.model.sceneLightsOn ?? false" aria-label="写实场景灯光" @update:value="updateModel({sceneLightsOn:$event})" /></div>
        <p class="field-hint">运行控制按场景提供；导出 GLB 保留独立设备网格。</p>
      </template>
      <template v-if="form.model.kind === 'park'">
        <div class="color-field"><span>水面流动</span><NSwitch :value="form.model.parkWaterRunning ?? true" aria-label="软件园水面流动" @update:value="updateModel({ parkWaterRunning: $event })" /></div>
        <div class="color-field"><span>楼宇灯光</span><NSwitch :value="form.model.parkLightsOn ?? false" aria-label="软件园楼宇灯光" @update:value="updateModel({ parkLightsOn: $event })" /></div>
        <p class="field-hint">预览中可独立启停水面与开关灯光，拖动旋转模型、滚轮缩放。</p>
      </template>
      <template v-if="form.model.kind === 'smart-park'">
        <div class="color-field"><span>喷灌运行</span><NSwitch :value="form.model.sceneWaterRunning ?? true" aria-label="公园默认喷灌运行" @update:value="updateModel({sceneWaterRunning:$event})" /></div>
        <div class="color-field"><span>园路照明</span><NSwitch :value="form.model.sceneLightsOn ?? false" aria-label="公园默认照明" @update:value="updateModel({sceneLightsOn:$event})" /></div>
        <div class="color-field"><span>数字孪生面板</span><NSwitch :value="form.model.smartParkDashboard ?? false" aria-label="公园数字孪生面板" @update:value="updateModel({smartParkDashboard:$event})" /></div>
        <p class="field-hint">预览时可独立控制喷灌、开关灯光、筛选和定位设备。面板为本地交互示例，尚未接入后台。</p>
      </template>
    </template>
    <template v-if="form.kind === 'chart'">
      <label class="field-label">图表类型</label>
      <NSelect
        :value="form.chartKind"
        :options="chartOptions"
        filterable
        @update:value="commit({ chartKind: $event, ...($event === 'status-trend' ? { chartSource: { ...form.chartSource!, source: 'status' } } : ['energy', 'energy-table'].includes($event) ? { chartSource: { ...form.chartSource!, source: 'energy' } } : {}) })"
      />
      <div class="color-field">
        <span>显示图例</span
        ><NSwitch :value="form.legend" @update:value="commit({ legend: $event })" />
      </div>
    </template>
    <template v-if="['input', 'textarea', 'password', 'select', 'multiselect', 'datetime'].includes(form.kind)">
      <label class="field-label">占位提示</label>
      <NInput
        v-model:value="form.placeholder"
        :input-props="{ 'aria-label': '占位提示' }"
        @change="commit({ placeholder: form.placeholder })"
      />
    </template>
    <template v-if="hasValue">
      <label class="field-label">默认值</label>
      <NSwitch
        v-if="form.kind === 'switch'"
        :value="!!form.value"
        @update:value="commit({ value: $event })"
      />
      <NInputNumber
        v-else-if="numeric"
        :value="Number(form.value)"
        :show-button="false"
        :input-props="{ 'aria-label': '组件默认值' }"
        @update:value="commit({ value: $event ?? 0 })"
      />
      <NSelect
        v-else-if="hasOptions"
        :value="form.value as string | string[]"
        :options="form.options"
        :multiple="['multiselect', 'checkbox'].includes(form.kind)"
        @update:value="commit({ value: $event })"
      />
      <NDatePicker
        v-else-if="form.kind === 'date' || form.kind === 'datetime'"
        :value="typeof form.value === 'number' ? form.value : null"
        :type="form.kind === 'datetime' ? 'datetime' : 'date'"
        :format="form.kind === 'datetime' ? 'yyyy-MM-dd HH:mm:ss' : 'yyyy-MM-dd'"
        :placeholder="form.kind === 'datetime' ? form.placeholder : undefined"
        clearable
        @update:value="commit({ value: $event ?? '' })"
      />
      <NTimePicker
        v-else-if="form.kind === 'time'"
        :value="typeof form.value === 'number' ? form.value : null"
        clearable
        @update:value="commit({ value: $event ?? '' })"
      />
      <NColorPicker
        v-else-if="form.kind === 'color'"
        :value="String(form.value)"
        :show-alpha="false"
        @complete="commit({ value: $event })"
      />
      <NInput
        v-else
        v-model:value="defaultText"
        :input-props="{ 'aria-label': '组件默认值' }"
        @change="commit({ value: $event })"
      />
    </template>
    <template v-if="hasRange">
      <div class="field-grid">
        <div>
          <label class="field-label">最小值</label
          ><NInputNumber
            v-model:value="form.min"
            :show-button="false"
            @blur="commit({ min: form.min })"
          />
        </div>
        <div>
          <label class="field-label">最大值</label
          ><NInputNumber
            v-model:value="form.max"
            :show-button="false"
            @blur="commit({ max: form.max })"
          />
        </div>
      </div>
      <label class="field-label">步长</label
      ><NInputNumber v-model:value="form.step" :min="0.001" @blur="commit({ step: form.step })" />
    </template>
    <template
      v-if="
        form.kind === 'statistic' || (form.kind === 'chart' && form.chartKind.includes('gauge'))
      "
    >
      <label class="field-label">单位</label
      ><NInput v-model:value="form.unit" @change="commit({ unit: form.unit })" />
    </template>
    <template v-if="['card', 'statistic', 'button'].includes(form.kind)">
      <label class="field-label">{{ form.kind === 'button' ? '点击后的文字' : '内容' }}</label>
      <NInput
        v-model:value="form.content"
        type="textarea"
        :autosize="{ minRows: 3, maxRows: 6 }"
        :input-props="{ 'aria-label': '组件内容' }"
        @change="commit({ content: form.content })"
      />
    </template>
    <CardProperties v-if="form.kind === 'card'" :settings="form.card" @update="commit({ card: $event })" />
    <template v-if="form.kind === 'table'">
      <TableProperties embedded :widget="widget" @update="emit('update', $event)" />
      <div class="color-field">
        <span>斑马纹</span
        ><NSwitch :value="form.striped" @update:value="commit({ striped: $event })" />
      </div>
      <label class="field-label">每页行数</label
      ><NInputNumber
        :value="form.pageSize"
        :min="1"
        :max="100"
        @update:value="commit({ pageSize: $event ?? 5 })"
      />
    </template>
    <div class="color-field">
      <span>主题色</span
      ><NColorPicker
        :value="form.color"
        :show-alpha="false"
        :modes="['hex']"
        @complete="commit({ color: $event })"
      />
    </div>
    <div
      v-if="
        !['video', 'chart', 'card', 'table', 'statistic', 'list', 'progress'].includes(form.kind)
      "
      class="color-field"
    >
      <span>禁用交互</span
      ><NSwitch :value="form.disabled" @update:value="commit({ disabled: $event })" />
    </div>
    <NButton
      v-if="hasOptions || ['chart', 'table', 'tabs'].includes(form.kind)"
      secondary
      block
      class="config-apply"
      @click="openData"
      >编辑{{ dataTitle }}</NButton
    >
    <p class="config-note">编辑时拖动和调整尺寸，点击顶部“预览”操作组件。</p>
    <p v-if="error && !showData" class="config-error">{{ error }}</p>
  </section>
  <NModal
    :show="showData"
    @update:show="!$event && dataClose.requestClose()"
    preset="card"
    :title="dataTitle"
    style="width: 760px; max-width: 90vw"
  >
    <p class="muted-description">{{ dataHint }}</p>
    <NInput
      v-model:value="draft"
      type="textarea"
      :autosize="{ minRows: 15, maxRows: 24 }"
      :input-props="{ 'aria-label': dataTitle + ' JSON', spellcheck: false }"
    />
    <p v-if="error" role="alert" style="color: #d97070">{{ error }}</p>
    <template #footer
      ><div style="display: flex; gap: 10px; justify-content: flex-end">
        <NButton @click="dataClose.requestClose">取消</NButton
        ><NButton type="primary" @click="applyData">应用数据</NButton>
      </div></template
    >
  </NModal>
</template>
