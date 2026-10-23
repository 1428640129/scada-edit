<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { NButton, NSelect, NInput, NSwitch, NAlert } from 'naive-ui'
import AppIcon from './AppIcon.vue'
import {
  actionOptions,
  conditionOptions,
  createEventRule,
  parseEvents,
  propertyOptions,
  triggerOptions,
  type EventRule,
} from '../core/behaviors'
import { uid, type StudioPen } from '../core/types'
const props = defineProps<{
  pen: StudioPen
  targets: { id: string; label: string }[]
  pages: { id: string; name: string }[]
}>()
const emit = defineEmits<{ update: [events: EventRule[]] }>()
const error = ref('')
const rules = ref<EventRule[]>([])
watch(
  () => [props.pen.id, JSON.stringify(props.pen.studioEvents)],
  () => {
    rules.value = structuredClone(props.pen.studioEvents ?? [])
    error.value = ''
  },
  { immediate: true },
)
const targets = computed(() => [
  { label: '当前组件', value: '' },
  ...props.targets
    .filter((p) => p.id !== props.pen.id)
    .map((p) => ({ label: p.label, value: p.id })),
])
const triggers = computed(() =>
  triggerOptions.filter(
    (item) =>
      item.value !== 'change' ||
      [
        'input',
        'textarea',
        'password',
        'number',
        'select',
        'multiselect',
        'radio',
        'checkbox',
        'switch',
        'slider',
        'date',
        'datetime',
        'time',
        'color',
        'tabs',
      ].includes(props.pen.widget?.kind ?? ''),
  ),
)
function commit(value: EventRule[]) {
  rules.value = value
  try {
    emit('update', parseEvents(value))
    error.value = ''
  } catch (cause) {
    error.value = (cause as Error).message
  }
}
function add() {
  commit([...rules.value, createEventRule(uid())])
}
function patch(id: string, value: Partial<EventRule>) {
  commit(rules.value.map((rule) => (rule.id === id ? { ...rule, ...value } : rule)))
}
function remove(id: string) {
  commit(rules.value.filter((rule) => rule.id !== id))
}
function actions(rule: EventRule) {
  return actionOptions.filter(
    (item) => rule.trigger !== 'dataChange' || !['link', 'navigate'].includes(item.value),
  )
}
function changeTrigger(rule: EventRule, trigger: EventRule['trigger']) {
  patch(rule.id, {
    trigger,
    ...(trigger === 'dataChange' && ['link', 'navigate'].includes(rule.action)
      ? { action: 'setProperty' as const }
      : {}),
  })
}
</script>
<template>
  <section class="property-section behavior-panel">
    <div class="section-label">
      交互事件 <span>{{ rules.length }} / 30</span>
    </div>
    <NButton block dashed :disabled="rules.length >= 30" @click="add"
      ><template #icon><AppIcon name="plus" :size="15" /></template>添加事件</NButton
    >
    <p v-if="!rules.length" class="muted-description">
      给组件配置交互。例如：点击按钮隐藏图形，点位变为 1 时播放设备动画。
    </p>
    <NAlert v-if="error" type="error" :show-icon="false" class="behavior-error">{{ error }}</NAlert>
    <article
      v-for="(rule, index) in rules"
      :key="rule.id"
      class="event-rule"
      :data-event-id="rule.id"
    >
      <header>
        <strong>事件 {{ index + 1 }}</strong
        ><NSwitch
          size="small"
          :value="rule.enabled"
          :aria-label="'启用事件 ' + (index + 1)"
          @update:value="patch(rule.id, { enabled: $event })"
        /><NButton
          quaternary
          circle
          size="tiny"
          :aria-label="'删除事件 ' + (index + 1)"
          @click="remove(rule.id)"
          ><AppIcon name="trash" :size="15"
        /></NButton>
      </header>
      <div class="event-field">
        <label class="field-label">触发方式</label
        ><NSelect
          :value="rule.trigger"
          :options="triggers"
          data-testid="event-trigger"
          @update:value="changeTrigger(rule, $event)"
        />
      </div>
      <div class="event-field">
        <label class="field-label">执行动作</label
        ><NSelect
          :value="rule.action"
          :options="actions(rule)"
          data-testid="event-action"
          @update:value="patch(rule.id, { action: $event })"
        />
      </div>
      <div v-if="!['navigate', 'link', 'message'].includes(rule.action)" class="event-field">
        <label class="field-label">目标组件</label
        ><NSelect
          :value="rule.targetId"
          :options="targets"
          filterable
          data-testid="event-target"
          @update:value="patch(rule.id, { targetId: $event })"
        />
        <NAlert
          v-if="rule.targetId && !targets.some((t) => t.value === rule.targetId)"
          type="warning"
          :show-icon="false"
          >目标组件已删除，请重新选择。</NAlert
        >
      </div>
      <div v-if="rule.action === 'setProperty'" class="event-field">
        <label class="field-label">目标属性</label
        ><NSelect
          :value="rule.property"
          :options="[...propertyOptions]"
          data-testid="event-property"
          @update:value="patch(rule.id, { property: $event })"
        />
      </div>
      <template v-if="['setProperty', 'message'].includes(rule.action)">
        <div class="event-field">
          <label class="field-label">取值方式</label
          ><NSelect
            :value="rule.valueSource"
            :options="[
              { label: '固定值', value: 'fixed' },
              { label: '触发时的值', value: 'trigger' },
            ]"
            data-testid="event-value-source"
            @update:value="patch(rule.id, { valueSource: $event })"
          />
        </div>
        <div v-if="rule.valueSource === 'fixed'" class="event-field">
          <label class="field-label">{{ rule.action === 'message' ? '消息内容' : '目标值' }}</label>
          <NSelect
            v-if="rule.action === 'setProperty' && ['visible', 'disabled'].includes(rule.property)"
            :value="rule.value"
            :options="[
              { label: '是', value: 'true' },
              { label: '否', value: 'false' },
            ]"
            data-testid="event-boolean"
            @update:value="patch(rule.id, { value: $event })"
          />
          <NInput
            v-else
            v-model:value="rule.value"
            :input-props="{ 'aria-label': '事件目标值' }"
            placeholder="填写文字、数字或 #rrggbb 颜色"
            @change="patch(rule.id, { value: $event })"
          />
        </div>
      </template>
      <div v-if="rule.action === 'navigate'" class="event-field">
        <label class="field-label">目标画布</label
        ><NSelect
          :value="rule.pageId"
          :options="pages.map((p) => ({ label: p.name, value: p.id }))"
          data-testid="event-page"
          @update:value="patch(rule.id, { pageId: $event })"
        />
      </div>
      <div v-if="rule.action === 'link'" class="event-field">
        <label class="field-label">链接地址</label
        ><NInput
          v-model:value="rule.url"
          :input-props="{ 'aria-label': '事件链接地址' }"
          placeholder="https://"
          @change="patch(rule.id, { url: $event })"
        />
        <p class="muted-description">预览中在新窗口打开。</p>
      </div>
      <div class="event-field">
        <label class="field-label">执行条件</label
        ><NSelect
          :value="rule.condition"
          :options="[...conditionOptions]"
          data-testid="event-condition"
          @update:value="patch(rule.id, { condition: $event })"
        />
      </div>
      <div v-if="rule.condition !== 'always'" class="event-field">
        <label class="field-label">比较值</label>
        <NInput
          v-model:value="rule.compareValue"
          :input-props="{ 'aria-label': '条件比较值' }"
          placeholder="触发值与此值比较"
          @change="patch(rule.id, { compareValue: $event })"
        />
      </div>
    </article>
    <p class="muted-description">
      事件只在预览中执行；修改数值仅用于画面联动。设备下发沿用“数据”中的点位写入配置。
    </p>
  </section>
</template>
