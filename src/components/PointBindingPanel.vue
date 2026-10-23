<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { NButton, NInput, NInputNumber, NSelect, NSwitch, NAlert } from 'naive-ui'
import { useDataSourceStore } from '../stores/data-source'
import { parseBinding } from '../core/point-protocol'
import type { DataPoint, PointBinding, StudioPen } from '../core/types'
import AppIcon from './AppIcon.vue'
import PointPicker from './PointPicker.vue'
const props = defineProps<{ pen: StudioPen }>()
const emit = defineEmits<{ update: [binding: PointBinding | undefined] }>()
const data = useDataSourceStore()
const pickerOpen = ref(false)
const empty = (): PointBinding => ({
  pointId: '',
  name: '',
  mode: 'value',
  suffix: '',
  source: 'mqtt',
  access: 'readonly',
  action: 'set1',
  mappings: [],
})
const form = reactive<PointBinding>(empty())
watch(
  () => [props.pen.id, props.pen.binding] as const,
  (value, previous) => {
    const [, binding] = value
    const oldId = previous?.[0]
    if (binding)
      Object.assign(form, empty(), structuredClone(binding), { source: binding.source || 'demo' })
    else if (oldId !== props.pen.id) Object.assign(form, empty())
  },
  { immediate: true },
)
const real = computed(() => form.source === 'mqtt')
const current = computed(() => data.readings[form.pointId])
const writable = computed(
  () =>
    !!props.pen.widget &&
    [
      'input',
      'textarea',
      'password',
      'number',
      'switch',
      'select',
      'radio',
      'slider',
      'button',
      'date',
      'datetime',
      'time',
      'color',
    ].includes(props.pen.widget.kind),
)
const signs = [
  { label: '不计算', value: '' },
  { label: '乘 ×', value: '*' },
  { label: '除 ÷', value: '/' },
  { label: '加 +', value: '+' },
  { label: '减 −', value: '-' },
]
function commit() {
  emit('update', form.pointId ? parseBinding({ ...form }) : undefined)
}
function sourceChanged(source: 'mqtt') {
  Object.assign(form, empty(), { source, pointId: '' })
  emit('update', undefined)
}
function picked(point: DataPoint) {
  Object.assign(form, {
    source: 'mqtt',
    pointId: point.id,
    name: point.name,
    suffix: point.unit,
    gatewayId: point.gatewayId,
    pointNum: point.pointNum,
    deviceId: point.deviceId,
    deviceName: point.deviceName,
  })
  data.registerPoints([point])
  data.setMode('mqtt')
  commit()
}
function clear() {
  form.pointId = ''
  form.name = ''
  emit('update', undefined)
}
function addMapping() {
  form.mappings = [
    ...(form.mappings || []),
    { operator: '=', value: '1', text: '运行中', color: '#218367' },
  ]
  commit()
}
function removeMapping(index: number) {
  form.mappings?.splice(index, 1)
  commit()
}
function accessChanged(value: boolean) {
  form.access = value ? 'readwrite' : 'readonly'
  commit()
}
</script>
<template>
  <section class="property-section point-binding-panel">
    <div class="section-label">
      点位绑定
    </div>
    <label class="field-label">数据来源</label>
    <NSelect
      :value="real ? 'mqtt' : null"
      placeholder="选择数据来源"
      :options="[
        { label: '点位', value: 'mqtt' },
      ]"
      data-testid="binding-source"
      @update:value="sourceChanged"
    />
    <template v-if="real">
      <div class="bound-point">
        <strong>{{ form.name || '尚未选择点位' }}</strong>
        <code v-if="form.pointId">{{ form.pointId }}</code>
        <span v-if="form.pointNum">IO：{{ form.pointNum }}</span>
        <small v-if="current">最新值：{{ current.value ?? '—' }} {{ form.suffix }}</small>
      </div>
      <div class="connection-actions">
        <NButton size="small" type="primary" @click="pickerOpen = true">选择点位</NButton
        ><NButton v-if="form.pointId" size="small" @click="clear">解绑</NButton>
      </div>
      <NAlert v-if="data.error" type="warning" :show-icon="false">{{ data.error }}</NAlert>
    </template>
    <div class="binding-fields">
      <div>
        <label class="field-label">显示方式</label
        ><NSelect
          v-model:value="form.mode"
          :options="[
            { label: '数值文本', value: 'value' },
            { label: '运行 / 停止状态', value: 'status' },
          ]"
          @update:value="commit"
        />
      </div>
      <div>
        <label class="field-label">单位 / 后缀</label
        ><NInput
          v-model:value="form.suffix"
          placeholder="例如： °C"
          :input-props="{ 'aria-label': '点位单位' }"
          @change="commit"
        />
      </div>
    </div>
    <template v-if="real && form.pointId">
      <div class="binding-fields">
        <div>
          <label class="field-label">读取计算</label
          ><NSelect v-model:value="form.readSign" :options="signs" @update:value="commit" />
        </div>
        <div>
          <label class="field-label">读取标度因子</label
          ><NInputNumber
            v-model:value="form.readFactor"
            :input-props="{ 'aria-label': '读取标度因子' }"
            @update:value="commit"
          />
        </div>
        <div>
          <label class="field-label">小数位数</label
          ><NInputNumber
            v-model:value="form.decimals"
            :min="0"
            :max="8"
            :input-props="{ 'aria-label': '小数位数' }"
            placeholder="保留原值"
            @update:value="commit"
          />
        </div>
      </div>
      <div class="binding-subheading">
        <strong>状态映射</strong><NButton text size="small" @click="addMapping">添加规则</NButton>
      </div>
      <div v-for="(mapping, index) in form.mappings" :key="index" class="mapping-row">
        <NSelect
          class="mapping-operator"
          v-model:value="mapping.operator"
          :options="['=', '!=', '>', '>=', '<', '<='].map((value) => ({ label: value, value }))"
          @update:value="commit"
        />
        <NInput
          class="mapping-value"
          v-model:value="mapping.value"
          placeholder="状态值"
          @change="commit"
        />
        <NInput
          class="mapping-text"
          v-model:value="mapping.text"
          placeholder="显示文本"
          @change="commit"
        />
        <input
          v-model="mapping.color"
          class="mapping-color"
          type="color"
          aria-label="状态文字颜色"
          @change="commit"
        />
        <NButton
          quaternary
          circle
          size="small"
          type="error"
          class="mapping-remove"
          :aria-label="'删除状态规则 ' + (index + 1)"
          :title="'删除状态规则 ' + (index + 1)"
          @click="removeMapping(index)"
          ><template #icon><AppIcon name="trash" :size="14" /></template
        ></NButton
        >
      </div>
      <template v-if="writable">
        <div class="color-field">
          <span>允许操作写入</span
          ><NSwitch
            :value="form.access === 'readwrite'"
            aria-label="允许操作写入"
            @update:value="accessChanged"
          />
        </div>
        <template v-if="form.access === 'readwrite'">
          <div v-if="pen.widget?.kind === 'button'" class="binding-fields">
            <div>
              <label class="field-label">按钮动作</label
              ><NSelect
                v-model:value="form.action"
                :options="[
                  { label: '写入 1（开）', value: 'set1' },
                  { label: '写入 0（关）', value: 'set0' },
                  { label: '切换开 / 关', value: 'toggle' },
                  { label: '自定义值', value: 'custom' },
                ]"
                @update:value="commit"
              />
            </div>
            <div v-if="form.action === 'custom'">
              <label class="field-label">下发值</label
              ><NInput
                :value="String(form.controlValue ?? '')"
                :input-props="{ 'aria-label': '自定义下发值' }"
                @update:value="form.controlValue = $event"
                @change="commit"
              />
            </div>
          </div>
          <div class="binding-fields">
            <div>
              <label class="field-label">写入计算</label
              ><NSelect v-model:value="form.writeSign" :options="signs" @update:value="commit" />
            </div>
            <div>
              <label class="field-label">写入标度因子</label
              ><NInputNumber
                v-model:value="form.writeFactor"
                :input-props="{ 'aria-label': '写入标度因子' }"
                @update:value="commit"
              />
            </div>
          </div>
          <p class="muted-description">
            预览中由用户操作下发。输入框按回车或失焦提交；开关、选择器及按钮即时提交。
          </p>
        </template>
      </template>
    </template>
    <PointPicker
      v-model:show="pickerOpen"
      :selected-id="form.pointId"
      :gateway-id="form.gatewayId"
      @select="picked"
    />
  </section>
</template>
