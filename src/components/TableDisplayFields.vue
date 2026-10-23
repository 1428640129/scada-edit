<script setup lang="ts">
import { ref } from 'vue'
import { NButton, NInput, NInputNumber, NSelect } from 'naive-ui'
import type { TableDisplay, TableMapping } from '../core/table'
import { readImageAsset } from '../core/assets'
import TableDisplayType from './TableDisplayType.vue'
import AppIcon from './AppIcon.vue'
const props = defineProps<{ modelValue: TableDisplay; hideType?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [value: TableDisplay] }>()
const error = ref('')
const signs = ['', '*', '/', '+', '-'].map((value) => ({ value, label: value || '不计算' }))
function patch(value: Partial<TableDisplay>) {
  emit('update:modelValue', { ...props.modelValue, ...value })
}
function mapping(index: number, value: Partial<TableMapping>) {
  patch({
    imageMappings: (props.modelValue.imageMappings || []).map((row, i) =>
      i === index ? { ...row, ...value } : row,
    ),
  })
}
function output(value: Partial<NonNullable<TableDisplay['clickOutput']>>) {
  patch({ clickOutput: { ...props.modelValue.clickOutput, ...value } })
}
async function pickImage(event: Event, index: number) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  try {
    const image = await readImageAsset(file)
    mapping(index, { imageUrl: image.dataUrl, ossId: '' })
    error.value = ''
  } catch (cause) {
    error.value = (cause as Error).message
  }
}
</script>
<template>
  <div class="table-display-fields">
    <div v-if="!hideType" class="display-type-field">
      <label>回显方式</label
      ><TableDisplayType
        :model-value="modelValue.cellType || 'text'"
        @update:model-value="$event !== 'inherit' && patch({ cellType: $event })"
      />
    </div>
    <div class="mapping-section-heading">
      <span>{{ modelValue.cellType === 'image' ? '图片映射' : '文字映射' }}</span
      ><small>点位值 → 回显内容</small>
    </div>
    <p v-if="!modelValue.imageMappings?.length" class="mapping-empty">
      {{
        modelValue.cellType === 'image'
          ? '为不同的点位值选择图片，例如 0 显示停止图，1 显示运行图。'
          : '将点位值转换为文字，例如 0 显示“停止”，1 显示“运行”。'
      }}
    </p>
    <div
      v-for="(row, index) in modelValue.imageMappings || []"
      :key="index"
      class="table-mapping-row"
    >
      <div class="mapping-condition">
        <NSelect
          :value="row.operator || '='"
          size="small"
          :options="['=', '!=', '>', '>=', '<', '<='].map((value) => ({ label: value, value }))"
          @update:value="mapping(index, { operator: $event })"
        />
        <NInput
          :value="row.value"
          size="small"
          :input-props="{ 'aria-label': '映射原始值 ' + (index + 1) }"
          placeholder="点位值，如 0"
          @update:value="mapping(index, { value: $event })"
        />
        <button
          type="button"
          class="remove-mapping"
          :aria-label="'删除映射 ' + (index + 1)"
          @click="
            patch({ imageMappings: (modelValue.imageMappings || []).filter((_, i) => i !== index) })
          "
        >
          <AppIcon name="x" :size="13" />
        </button>
      </div>
      <template v-if="modelValue.cellType === 'image'">
        <label class="mapping-image-picker"
          ><img v-if="row.imageUrl" :src="row.imageUrl" :alt="'映射图片 ' + (index + 1)" /><span
            v-else
            class="mapping-image-placeholder"
            ><AppIcon name="image" :size="20" /></span
          ><span
            >{{ row.imageUrl ? '更换图片' : '选择回显图片' }}<small>PNG / JPG / WebP</small></span
          ><input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            hidden
            @change="pickImage($event, index)"
        /></label>
        <details class="mapping-image-address">
          <summary>使用图片地址</summary>
          <NInput
            :value="row.imageUrl"
            size="small"
            :input-props="{ 'aria-label': '映射图片地址 ' + (index + 1) }"
            placeholder="粘贴图片地址"
            @update:value="mapping(index, { imageUrl: $event, ossId: '' })"
          />
        </details>
      </template>
      <div v-else class="mapping-text-output">
        <AppIcon name="chevron" :size="14" /><NInput
          :value="row.label"
          size="small"
          :input-props="{ 'aria-label': '映射文字 ' + (index + 1) }"
          placeholder="回显文字，如 停止"
          @update:value="mapping(index, { label: $event })"
        />
      </div>
    </div>
    <NButton
      class="add-mapping"
      size="small"
      dashed
      @click="
        patch({
          imageMappings: [
            ...(modelValue.imageMappings || []),
            { value: '', label: '', operator: '=' },
          ],
        })
      "
      ><template #icon><AppIcon name="plus" :size="13" /></template>增加映射</NButton
    >
    <div v-if="modelValue.cellType === 'image'" class="table-field-grid image-size-fields">
      <label
        >图片宽度 <small>px</small
        ><NInputNumber
          size="small"
          :value="modelValue.imageWidth ?? 24"
          :min="1"
          :max="2000"
          :show-button="false"
          @update:value="patch({ imageWidth: $event ?? 24 })"
      /></label>
      <label
        >图片高度 <small>px</small
        ><NInputNumber
          size="small"
          :value="modelValue.imageHeight ?? 24"
          :min="1"
          :max="2000"
          :show-button="false"
          @update:value="patch({ imageHeight: $event ?? 24 })"
      /></label>
    </div>
    <details class="table-display-advanced">
      <summary>
        <AppIcon name="hash" :size="13" /><span>数值格式</span><AppIcon name="select" :size="13" />
      </summary>
      <div class="advanced-fields">
        <label
          >显示格式 / 单位<NInput
            size="small"
            :value="modelValue.displayFormat || ''"
            placeholder="例如 *℃、*%"
            @update:value="patch({ displayFormat: $event })"
        /></label>
        <div class="table-field-grid">
          <label
            >读值计算<NSelect
              size="small"
              :value="modelValue.computeSign || ''"
              :options="signs"
              @update:value="patch({ computeSign: $event })" /></label
          ><label
            >读值因子<NInputNumber
              size="small"
              :show-button="false"
              :value="modelValue.scalingFactor ?? null"
              @update:value="patch({ scalingFactor: $event ?? undefined })"
          /></label>
        </div>
        <label
          >小数位数<NInputNumber
            size="small"
            :value="modelValue.decimalPlaces ?? null"
            :min="0"
            :max="12"
            :precision="0"
            @update:value="patch({ decimalPlaces: $event ?? undefined })"
        /></label>
      </div>
    </details>
    <details class="table-display-advanced">
      <summary>
        <AppIcon name="event" :size="13" /><span>操作下发</span
        ><small>{{ modelValue.clickOutput?.dispatchType ? '已配置' : '未开启' }}</small
        ><AppIcon name="select" :size="13" />
      </summary>
      <div class="advanced-fields">
        <NSelect
          size="small"
          :value="modelValue.clickOutput?.dispatchType || ''"
          data-testid="table-dispatch-type"
          :options="[
            { label: '不下发', value: '' },
            { label: '开关量（点击切换）', value: 'switch' },
            { label: '多状态量（选择下发）', value: 'multi' },
            { label: '模拟量（输入下发）', value: 'analog' },
          ]"
          @update:value="
            output({
              dispatchType: $event,
              action: $event === 'switch' ? 'toggle' : '',
              options: [],
            })
          "
        />
        <template v-if="modelValue.clickOutput?.dispatchType">
          <template v-if="modelValue.clickOutput.dispatchType === 'switch'">
            <label
              >开关动作<NSelect
                size="small"
                :value="modelValue.clickOutput.action || 'toggle'"
                :options="[
                  { label: '取反', value: 'toggle' },
                  { label: '置 0', value: 'set0' },
                  { label: '置 1', value: 'set1' },
                  { label: '指定值', value: 'custom' },
                ]"
                @update:value="output({ action: $event, options: [] })"
            /></label>
            <NInput
              v-if="modelValue.clickOutput.action === 'custom'"
              size="small"
              :value="String(modelValue.clickOutput.controlValue ?? '')"
              placeholder="指定下发值"
              @update:value="output({ controlValue: $event })"
            />
          </template>
          <div class="table-field-grid">
            <label
              >下发计算<NSelect
                size="small"
                :value="modelValue.clickOutput.computeSign || ''"
                :options="signs"
                @update:value="output({ computeSign: $event })" /></label
            ><label
              >下发因子<NInputNumber
                size="small"
                :show-button="false"
                :value="modelValue.clickOutput.scalingFactor ?? null"
                @update:value="output({ scalingFactor: $event ?? undefined })"
            /></label>
          </div>
          <template v-if="modelValue.clickOutput.dispatchType === 'multi'">
            <div
              v-for="(option, index) in modelValue.clickOutput.options || []"
              :key="index"
              class="table-output-option"
            >
              <NInput
                size="small"
                :value="option.label"
                placeholder="选项名称"
                :input-props="{ 'aria-label': '下发名称 ' + (index + 1) }"
                @update:value="
                  output({
                    options: modelValue.clickOutput!.options!.map((o, i) =>
                      i === index ? { ...o, label: $event } : o,
                    ),
                  })
                "
              />
              <NInput
                size="small"
                :value="option.value"
                placeholder="下发值"
                :input-props="{ 'aria-label': '下发值 ' + (index + 1) }"
                @update:value="
                  output({
                    options: modelValue.clickOutput!.options!.map((o, i) =>
                      i === index ? { ...o, value: $event } : o,
                    ),
                  })
                "
              />
              <button
                type="button"
                class="remove-mapping"
                :aria-label="'删除下发选项 ' + (index + 1)"
                @click="
                  output({
                    options: modelValue.clickOutput!.options!.filter((_, i) => i !== index),
                  })
                "
              >
                <AppIcon name="x" :size="13" />
              </button>
            </div>
            <NButton
              size="small"
              dashed
              @click="
                output({
                  options: [...(modelValue.clickOutput.options || []), { label: '', value: '' }],
                })
              "
              >增加下发选项</NButton
            >
          </template>
          <p class="display-hint">预览中操作单元格时下发，实时回显不会触发写入。</p>
        </template>
      </div>
    </details>
    <p v-if="error" role="alert" class="config-error">{{ error }}</p>
  </div>
</template>
<style scoped>
.table-display-fields {
  display: grid;
  gap: 9px;
  min-width: 0;
  font-size: 12px;
  color: var(--studio-text, #303d53);
}
.display-type-field {
  display: grid;
  gap: 8px;
  margin-bottom: 6px;
}
.display-type-field > label,
.mapping-section-heading > span {
  color: var(--studio-secondary, #64748b);
  font-size: 11px;
  font-weight: 500;
}
.mapping-section-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.mapping-section-heading > small {
  color: var(--studio-muted, #9aa5b6);
  font-size: 10px;
}
.mapping-empty {
  margin: 0;
  padding: 12px;
  border: 1px dashed var(--studio-border, #dfe5ef);
  border-radius: 5px;
  color: var(--studio-muted, #929db0);
  font-size: 11px;
  line-height: 1.7;
  background: var(--studio-input, #fafbfe);
}
.table-mapping-row {
  display: grid;
  gap: 8px;
  padding: 9px;
  border: 1px solid var(--studio-border, #e6eaf1);
  background: var(--studio-input, #f8faff);
  border-radius: 6px;
  min-width: 0;
}
.mapping-condition {
  display: flex;
  align-items: center;
  gap: 6px;
}
.mapping-condition > .n-select {
  width: 62px;
  flex-shrink: 0;
}
.mapping-condition > .n-input {
  min-width: 0;
  flex: 1;
}
.remove-mapping {
  border: 0;
  padding: 4px;
  background: transparent;
  display: grid;
  place-items: center;
  color: var(--studio-muted, #8a98ae);
  border-radius: 3px;
}
.remove-mapping:hover {
  color: #dc6666;
  background: #f5747410;
}
.mapping-text-output {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--studio-muted, #9aa7b9);
}
.mapping-image-picker {
  display: flex;
  align-items: center;
  gap: 10px;
  cursor: pointer;
  padding: 8px;
  border: 1px dashed var(--studio-border, #dbe2ed);
  border-radius: 5px;
  background: var(--studio-panel, #fff);
}
.mapping-image-picker:hover {
  border-color: var(--studio-accent, #3564e4);
}
.mapping-image-picker > img,
.mapping-image-placeholder {
  width: 44px;
  height: 38px;
  object-fit: contain;
  border-radius: 4px;
  background: var(--studio-hover, #f1f4fa);
}
.mapping-image-placeholder {
  display: grid;
  place-items: center;
  color: var(--studio-muted, #9aa7b9);
}
.mapping-image-picker > span:last-of-type {
  display: grid;
  gap: 3px;
  color: var(--studio-accent, #4773dc);
  font-size: 11px;
}
.mapping-image-picker small {
  color: var(--studio-muted, #9aa5b6);
  font-size: 9px;
}
.mapping-image-address > summary {
  cursor: pointer;
  color: var(--studio-muted, #8c99ae);
  font-size: 10px;
}
.mapping-image-address > .n-input {
  margin-top: 7px;
}
.table-field-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 9px;
}
.table-field-grid label,
.advanced-fields > label {
  display: grid;
  gap: 5px;
  color: var(--studio-secondary, #78869c);
  font-size: 11px;
  min-width: 0;
}
.table-field-grid label > small {
  display: none;
}
.table-field-grid :deep(.n-input-number) {
  min-width: 0;
  width: 100%;
}
.image-size-fields {
  margin: 3px 0;
}
.table-display-advanced {
  border-top: 1px solid var(--studio-border, #edf0f5);
  padding-top: 10px;
  margin-top: 2px;
}
.table-display-advanced > summary {
  display: flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  list-style: none;
  color: var(--studio-secondary, #738198);
  font-size: 11px;
}
.table-display-advanced > summary::-webkit-details-marker {
  display: none;
}
.table-display-advanced > summary > span {
  flex: 1;
}
.table-display-advanced > summary > small {
  font-size: 10px;
  color: var(--studio-muted, #98a4b6);
}
.table-display-advanced > summary > svg:last-child {
  transition: transform 0.15s;
}
.table-display-advanced[open] > summary > svg:last-child {
  transform: rotate(180deg);
}
.advanced-fields {
  display: grid;
  gap: 10px;
  margin-top: 12px;
}
.table-output-option {
  display: flex;
  align-items: center;
  gap: 6px;
}
.table-output-option > .n-input {
  min-width: 0;
}
.display-hint {
  font-size: 10px;
  color: var(--studio-muted, #8b98af);
  line-height: 1.6;
  margin: 0;
}
.config-error {
  font-size: 11px;
  color: #db6767;
  margin: 0;
}
.table-display-fields :deep(.n-input),
.table-display-fields :deep(.n-select),
.table-display-fields :deep(.n-button) {
  font-size: 11px;
}
</style>
