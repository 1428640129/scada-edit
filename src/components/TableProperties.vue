<script setup lang="ts">
import { useDraftClose } from '../core/useUnsavedClose'
import { computed, onBeforeUnmount, ref, toRaw } from 'vue'
import { NButton, NInput, NModal, NSelect, NSwitch, NPagination, useMessage } from 'naive-ui'
import { parseWidget, type WidgetConfig } from '../core/widgets'
import {
  importTableData,
  parseTableDisplay,
  tableBinding,
  tableCell,
  type TableCell,
  type TableColumn,
  type TableDisplay,
} from '../core/table'
import type { DataPoint } from '../core/types'
import { useDataSourceStore } from '../stores/data-source'
import TableDisplayFields from './TableDisplayFields.vue'
import PointPicker from './PointPicker.vue'
import TableDisplayType from './TableDisplayType.vue'
import AppIcon from './AppIcon.vue'
const props = defineProps<{ widget: WidgetConfig; embedded?: boolean }>()
const emit = defineEmits<{ update: [widget: WidgetConfig] }>()
const data = useDataSourceStore()
const message = useMessage()
const show = ref(false),
  busy = ref(false),
  error = ref(''),
  notice = ref(''),
  page = ref(1)
const fileInput = ref<HTMLInputElement>()
const columnDraft = ref<TableColumn>(),
  cellDraft = ref<TableCell>(),
  cellValue = ref(''),
  cellOverrides = ref(false),
  picker = ref(false)
const columnClose = useDraftClose(() => !!columnDraft.value, () => columnDraft.value, () => { columnDraft.value = undefined })
const cellClose = useDraftClose(() => !!cellDraft.value, () => ({ cell: cellDraft.value, value: cellValue.value, overrides: cellOverrides.value }), () => { cellDraft.value = undefined })
const tableClose = useDraftClose(() => show.value, () => props.widget, () => { show.value = false }, {
  content: '表格修改已应用到画布，请及时点击顶部“保存”同步到后台，以免丢失。是否关闭？',
  positiveText: '确认关闭',
})
const visibleRows = computed(() => props.widget.rows.slice((page.value - 1) * 10, page.value * 10))
const expandedColumn = ref(''),
  columnQuery = ref('')
const displayColumns = computed(() =>
  props.widget.columns.filter((column) =>
    column.title.toLowerCase().includes(columnQuery.value.toLowerCase()),
  ),
)
function updateColumn(key: string, patch: TableDisplay) {
  apply({
    columns: props.widget.columns.map((column) =>
      column.key === key ? { ...column, ...patch } : column,
    ),
  })
}
function columnType(column: TableColumn, value: 'text' | 'image' | 'inherit') {
  if (value === 'inherit') return
  updateColumn(column.key, { cellType: value })
  expandedColumn.value = column.key
}
function cellType(value: 'text' | 'image' | 'inherit') {
  if (value === 'inherit') {
    cellOverrides.value = false
    return
  }
  overrideCell(true)
  updateCellDisplay({ cellType: value })
}
const currentCellType = computed(
  () =>
    (cellOverrides.value ? cellDraft.value?.cellType : undefined) ||
    props.widget.columns.find((column) => column.key === cellDraft.value?.key)?.cellType ||
    'text',
)
function overrideCount(key: string) {
  return (props.widget.tableCells || []).filter(
    (cell) => cell.key === key && (cell.cellType || cell.imageMappings),
  ).length
}
let epoch = 0
onBeforeUnmount(() => {
  epoch++
})
function apply(patch: Partial<WidgetConfig>) {
  try {
    emit('update', parseWidget({ ...props.widget, ...patch }))
    error.value = ''
    return true
  } catch (cause) {
    error.value = (cause as Error).message
    return false
  }
}
async function download() {
  try {
    const blob = await data.api.tableTemplate()
    const url = URL.createObjectURL(blob),
      link = document.createElement('a')
    link.href = url
    link.download = '表格导入模板.xlsx'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  } catch (cause) {
    error.value = (cause as Error).message
  }
}
async function importFile(event: Event) {
  const input = event.target as HTMLInputElement,
    file = input.files?.[0]
  input.value = ''
  if (!file || busy.value) return
  const version = ++epoch
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    const response = await data.api.importTable(file)
    if (version !== epoch) return
    const patch = importTableData(props.widget, response)
    if (apply(patch)) {
      notice.value = `已导入 ${patch.rows!.length} 行点位数据`
      page.value = 1
    }
  } catch (cause) {
    if (version === epoch) error.value = (cause as Error).message
  } finally {
    if (version === epoch) busy.value = false
  }
}
function addRow() {
  apply({
    rows: [...props.widget.rows, Object.fromEntries(props.widget.columns.map((c) => [c.key, '']))],
  })
}
function addColumn() {
  let index = props.widget.columns.length + 1
  while (props.widget.columns.some((c) => c.key === `col${index}`)) index++
  const key = `col${index}`
  apply({
    columns: [...props.widget.columns, { key, title: `列${index}` }],
    rows: props.widget.rows.map((row) => ({ ...row, [key]: '' })),
  })
}
function removeRow(row: number) {
  apply({
    rows: props.widget.rows.filter((_, i) => i !== row),
    tableCells: (props.widget.tableCells || [])
      .filter((c) => c.row !== row)
      .map((c) => ({ ...c, row: c.row > row ? c.row - 1 : c.row })),
  })
  page.value = Math.min(page.value, Math.max(1, Math.ceil((props.widget.rows.length - 1) / 10)))
}
function openCell(row: number, key: string) {
  const config = tableCell(props.widget, row, key)
  cellDraft.value = structuredClone(toRaw(config || { row, key }))
  cellDraft.value.binding = structuredClone(
    toRaw(
      tableBinding(props.widget, row, key) || {
        pointId: '',
        mode: 'value',
        suffix: '',
        source: 'mqtt',
        access: 'readonly',
      },
    ),
  )
  cellValue.value = String(props.widget.rows[row]?.[key] ?? '')
  cellOverrides.value =
    !!config && Object.keys(config).some((k) => !['row', 'key', 'binding', 'static'].includes(k))
}
function updateCellDisplay(value: TableDisplay) {
  if (cellDraft.value) cellDraft.value = { ...cellDraft.value, ...value }
}
function overrideCell(value: boolean) {
  if (value && cellDraft.value) {
    const column = props.widget.columns.find((c) => c.key === cellDraft.value!.key)
    if (column)
      cellDraft.value = {
        ...parseTableDisplay(column as unknown as Record<string, unknown>),
        ...cellDraft.value,
      }
  }
  cellOverrides.value = value
}
function saveCell() {
  const draft = cellDraft.value
  if (!draft) return
  const binding =
    !draft.static && draft.binding?.pointId.trim()
      ? { ...draft.binding, pointId: draft.binding.pointId.trim() }
      : undefined
  const cell: TableCell = cellOverrides.value
    ? { ...draft, binding }
    : { row: draft.row, key: draft.key, binding, static: draft.static }
  const rows = props.widget.rows.map((row, i) =>
    i === draft.row ? { ...row, [draft.key]: binding?.pointId || cellValue.value } : row,
  )
  if (
    apply({
      rows,
      tableCells: [
        ...(props.widget.tableCells || []).filter(
          (c) => c.row !== draft.row || c.key !== draft.key,
        ),
        cell,
      ],
    })
  ) {
    cellDraft.value = undefined
    message.success('单元格配置已应用')
  }
}
function selectPoint(point: DataPoint) {
  if (!cellDraft.value) return
  cellDraft.value.static = false
  cellDraft.value.binding = {
    pointId: point.id,
    name: point.name,
    mode: 'value',
    suffix: '',
    source: 'mqtt',
    access: 'readonly',
    gatewayId: point.gatewayId,
    pointNum: point.pointNum,
    deviceId: point.deviceId,
  }
}
function saveColumn() {
  const draft = columnDraft.value
  if (
    draft &&
    apply({ columns: props.widget.columns.map((c) => (c.key === draft.key ? draft : c)) })
  ) {
    columnDraft.value = undefined
    message.success('列配置已应用')
  }
}
function openColumn(column: TableColumn) {
  columnDraft.value = structuredClone(toRaw(column))
}
function removeColumn() {
  const key = columnDraft.value?.key
  if (!key) return
  if (
    apply({
      columns: props.widget.columns.filter((c) => c.key !== key),
      rows: props.widget.rows.map((row) =>
        Object.fromEntries(Object.entries(row).filter(([k]) => k !== key)),
      ),
      tableCells: (props.widget.tableCells || []).filter((c) => c.key !== key),
    })
  )
    columnDraft.value = undefined
}
</script>
<template>
  <section class="table-properties" :class="{ 'is-embedded': embedded }">
    <div class="table-section-heading">
      <strong><AppIcon name="table" :size="15" />表格数据</strong
      ><span>{{ widget.rows.length }} 行 · {{ widget.columns.length }} 列</span>
    </div>
    <div class="table-import-actions">
      <NButton size="small" @click="download"
        ><template #icon><AppIcon name="download" :size="14" /></template>下载表格模板</NButton
      >
      <NButton size="small" type="primary" :loading="busy" @click="fileInput?.click()"
        ><template #icon><AppIcon name="upload" :size="14" /></template>导入点位数据</NButton
      >
    </div>
    <input
      ref="fileInput"
      type="file"
      accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      hidden
      @change="importFile"
    />
    <button type="button" class="table-edit-entry" @click="show = true">
      <AppIcon name="grid" :size="15" /><span>配置表格行列与单元格</span
      ><AppIcon name="chevron" :size="14" />
    </button>
    <p v-if="notice" role="status" class="table-notice">
      <AppIcon name="check" :size="14" />{{ notice }}
    </p>
    <p v-if="error" role="alert" class="config-error">{{ error }}</p>
    <div class="table-display-section">
      <div class="table-section-heading">
        <strong><AppIcon name="eye" :size="15" />回显方式</strong><span>按列设置</span>
      </div>
      <p class="table-hint">选择回显文字或图片，单元格可单独设置。</p>
      <NInput
        v-if="widget.columns.length > 6"
        v-model:value="columnQuery"
        size="small"
        placeholder="搜索列名称"
        clearable
        :input-props="{ 'aria-label': '搜索表格列' }"
        ><template #prefix><AppIcon name="search" :size="14" /></template
      ></NInput>
      <div class="table-column-list">
        <div
          v-for="column in displayColumns"
          :key="column.key"
          class="table-column-card"
          :class="{ 'is-expanded': expandedColumn === column.key }"
          :data-column-key="column.key"
        >
          <div class="table-column-main">
            <span class="table-column-name" :title="column.title">{{ column.title }}</span>
            <TableDisplayType
              compact
              :model-value="column.cellType || 'text'"
              @update:model-value="columnType(column, $event)"
            />
            <button
              type="button"
              class="table-mapping-toggle"
              :aria-label="`配置${column.title}映射`"
              :aria-expanded="expandedColumn === column.key"
              @click="expandedColumn = expandedColumn === column.key ? '' : column.key"
            >
              <AppIcon name="settings" :size="15" />
            </button>
          </div>
          <div class="table-column-summary">
            <span>{{
              column.imageMappings?.length
                ? `${column.imageMappings.length} 条${
                    column.cellType === 'image' ? '图片' : '文字'
                  }映射`
                : '未设置值映射'
            }}</span>
            <span v-if="overrideCount(column.key)" class="table-override-count"
              >{{ overrideCount(column.key) }} 格单独配置</span
            >
            <button
              type="button"
              @click="expandedColumn = expandedColumn === column.key ? '' : column.key"
            >
              {{ expandedColumn === column.key ? '收起' : '配置映射' }}
            </button>
          </div>
          <div v-if="expandedColumn === column.key" class="table-inline-mappings">
            <TableDisplayFields
              hide-type
              :model-value="column"
              @update:model-value="updateColumn(column.key, $event)"
            />
          </div>
        </div>
        <p v-if="!displayColumns.length" class="table-hint">
          {{
            widget.columns.length ? '没有匹配的列' : '导入表格或新增列后，可在这里选择回显方式。'
          }}
        </p>
      </div>
    </div>
    <details class="table-options">
      <summary>
        <AppIcon name="sliders" :size="14" /><span>读取与分页</span
        ><AppIcon name="select" :size="14" />
      </summary>
      <div class="table-option-row">
        <span>单元格内容作为点位 ID</span
        ><NSwitch
          size="small"
          :value="widget.tablePointMode || false"
          @update:value="apply({ tablePointMode: $event })"
        />
      </div>
      <div class="table-option-row">
        <span>分页显示</span
        ><NSwitch
          size="small"
          :value="widget.tablePagination !== false"
          @update:value="apply({ tablePagination: $event })"
        />
      </div>
    </details>
  </section>
  <NModal
    :show="show"
    @update:show="!$event && tableClose.requestClose()"
    preset="card"
    :content-style="{ maxHeight: '65vh', overflow: 'auto' }"
    title="表格行列与单元格"
    style="width: 1000px; max-width: 94vw"
    class="table-settings-dialog"
  >
    <div class="table-config-actions">
      <NButton :disabled="busy" @click="addRow">增加行</NButton
      ><NButton :disabled="busy" @click="addColumn">增加列</NButton>
    </div>
    <p class="config-note">点击表头配置整列；点击单元格修改内容、点位、图片/文字映射及下发。</p>
    <div class="table-editor-scroll">
      <table class="table-editor-grid">
        <thead>
          <tr>
            <th>行号</th>
            <th v-for="column in widget.columns" :key="column.key">
              <button @click="openColumn(column)">{{ column.title }}</button>
            </th>
            <th>操作</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(row, index) in visibleRows" :key="index">
            <th>{{ (page - 1) * 10 + index + 1 }}</th>
            <td v-for="column in widget.columns" :key="column.key">
              <button
                :aria-label="`配置第${(page - 1) * 10 + index + 1}行${column.title}`"
                @click="openCell((page - 1) * 10 + index, column.key)"
              >
                {{ row[column.key] === '' || row[column.key] == null ? '（空）' : row[column.key] }}
              </button>
            </td>
            <td>
              <NButton size="tiny" @click="removeRow((page - 1) * 10 + index)">删除行</NButton>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <NPagination v-model:page="page" :page-size="10" :item-count="widget.rows.length" />
    <p v-if="error" role="alert" class="config-error">{{ error }}</p>
    <template #footer><NButton @click="tableClose.requestClose">完成</NButton></template>
  </NModal>
  <NModal
    :show="!!columnDraft"
    preset="card"
    :content-style="{ maxHeight: '65vh', overflow: 'auto' }"
    title="表格列配置"
    style="width: 600px; max-width: 94vw"
    class="table-column-dialog"
    @update:show="!$event && columnClose.requestClose()"
  >
    <template v-if="columnDraft">
      <label class="field-label">列标题</label><NInput v-model:value="columnDraft.title" />
      <label class="field-label">列宽</label
      ><NInput
        :value="String(columnDraft.width || '')"
        placeholder="自动，或 120 / 30%"
        @update:value="columnDraft.width = $event"
      />
      <label class="field-label">对齐</label
      ><NSelect
        v-model:value="columnDraft.align"
        :options="[
          { label: '居左', value: 'left' },
          { label: '居中', value: 'center' },
          { label: '居右', value: 'right' },
        ]"
      />
      <TableDisplayFields
        :model-value="columnDraft"
        @update:model-value="columnDraft = { ...columnDraft!, ...$event }"
      />
    </template>
    <p v-if="error" role="alert" class="config-error">{{ error }}</p>
    <template #footer
      ><div class="table-config-actions">
        <NButton @click="removeColumn">删除列</NButton
        ><NButton @click="columnClose.requestClose">取消</NButton
        ><NButton type="primary" @click="saveColumn">保存列配置</NButton>
      </div></template
    >
  </NModal>
  <NModal
    :show="!!cellDraft"
    preset="card"
    :content-style="{ maxHeight: '65vh', overflow: 'auto' }"
    title="表格单元格配置"
    style="width: 620px; max-width: 94vw"
    class="table-cell-dialog"
    @update:show="!$event && cellClose.requestClose()"
  >
    <template v-if="cellDraft">
      <label class="field-label">单元格内容</label
      ><NInput v-model:value="cellValue" :input-props="{ 'aria-label': '单元格内容' }" />
      <div class="color-field">
        <span>静态文字（不读取点位）</span><NSwitch v-model:value="cellDraft.static" />
      </div>
      <template v-if="!cellDraft.static && cellDraft.binding">
        <label class="field-label">点位 ID</label
        ><NInput
          v-model:value="cellDraft.binding.pointId"
          :input-props="{ 'aria-label': '单元格点位 ID' }"
        />
        <NButton @click="picker = true">选择单元格点位</NButton>
      </template>
      <div class="table-cell-display-choice">
        <label class="field-label">回显方式</label
        ><TableDisplayType
          allow-inherit
          :model-value="cellOverrides ? currentCellType : 'inherit'"
          @update:model-value="cellType"
        />
      </div>
      <TableDisplayFields
        v-if="cellOverrides"
        hide-type
        :model-value="cellDraft"
        @update:model-value="updateCellDisplay"
      />
      <p v-else class="config-note">
        当前跟随整列：回显{{
          currentCellType === 'image' ? '图片' : '文字'
        }}。选择文字或图片，可为本格配置独立映射。
      </p>
    </template>
    <p v-if="error" role="alert" class="config-error">{{ error }}</p>
    <template #footer
      ><div class="table-config-actions">
        <NButton @click="cellClose.requestClose">取消</NButton
        ><NButton type="primary" @click="saveCell">保存单元格配置</NButton>
      </div></template
    >
  </NModal>
  <PointPicker
    v-model:show="picker"
    :selected-id="cellDraft?.binding?.pointId"
    :gateway-id="cellDraft?.binding?.gatewayId"
    @select="selectPoint"
  />
</template>
<style scoped>
.table-properties {
  display: grid;
  gap: 12px;
  padding: 18px;
  color: var(--studio-text, #303d53);
  font-size: 12px;
  min-width: 0;
  border-bottom: 1px solid var(--studio-border, #edf0f5);
}
.table-properties.is-embedded {
  padding: 0;
  margin: 14px 0;
  border-bottom: 0;
}
.table-section-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.table-section-heading strong {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  font-weight: 600;
}
.table-section-heading strong > svg {
  color: var(--studio-muted, #7d8ba1);
}
.table-section-heading > span {
  color: var(--studio-muted, #929eb0);
  font-size: 11px;
  white-space: nowrap;
}
.table-import-actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.table-import-actions :deep(.n-button) {
  padding: 0 9px;
  font-size: 11px;
  height: 31px;
  border-radius: 6px;
}
.table-edit-entry {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 10px 11px;
  border: 1px solid var(--studio-border, #e6eaf1);
  background: var(--studio-input, #f8faff);
  border-radius: 6px;
  font-size: 12px;
  color: var(--studio-secondary, #586a86);
}
.table-edit-entry:hover {
  border-color: var(--studio-accent, #3564e4);
  color: var(--studio-accent, #3564e4);
}
.table-edit-entry span {
  flex: 1;
  text-align: left;
}
.table-display-section {
  display: grid;
  gap: 10px;
  padding-top: 7px;
}
.table-hint {
  margin: 0;
  color: var(--studio-muted, #8895aa);
  font-size: 11px;
  line-height: 1.6;
}
.table-column-list {
  display: grid;
  gap: 8px;
  min-width: 0;
}
.table-column-card {
  padding: 10px;
  border: 1px solid var(--studio-border, #e6eaf1);
  border-radius: 7px;
  background: var(--studio-panel, #fff);
  min-width: 0;
}
.table-column-card.is-expanded {
  border-color: var(--studio-accent, #7296f6);
}
.table-column-main {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.table-column-name {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  font-weight: 500;
  min-width: 25px;
}
.table-mapping-toggle {
  border: 0;
  padding: 5px;
  display: grid;
  place-items: center;
  background: transparent;
  color: var(--studio-muted, #8a98ae);
  border-radius: 4px;
}
.table-mapping-toggle:hover,
.table-mapping-toggle[aria-expanded='true'] {
  color: var(--studio-accent, #3564e4);
  background: var(--studio-active, #edf2ff);
}
.table-column-summary {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 7px;
  font-size: 10px;
  color: var(--studio-muted, #98a2b3);
}
.table-column-summary > button {
  margin-left: auto;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--studio-accent, #4773dc);
  font-size: 10px;
}
.table-override-count {
  padding-left: 6px;
  border-left: 1px solid var(--studio-border, #e5e9f1);
}
.table-inline-mappings {
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--studio-border, #edf0f5);
}
.table-options {
  border-top: 1px solid var(--studio-border, #edf0f5);
  padding-top: 12px;
}
.table-options summary {
  list-style: none;
  display: flex;
  align-items: center;
  gap: 7px;
  cursor: pointer;
  color: var(--studio-secondary, #738097);
  font-size: 11px;
}
.table-options summary::-webkit-details-marker {
  display: none;
}
.table-options summary > span {
  flex: 1;
}
.table-options summary > svg:last-child {
  transition: transform 0.15s;
}
.table-options[open] summary > svg:last-child {
  transform: rotate(180deg);
}
.table-option-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 12px;
  gap: 8px;
  color: var(--studio-secondary, #738097);
  font-size: 11px;
}
.table-notice {
  display: flex;
  align-items: center;
  gap: 6px;
  color: #29946d;
  font-size: 11px;
  margin: 0;
}
.config-note {
  margin: 8px 0;
  color: var(--studio-muted, #8a98ae);
  font-size: 11px;
  line-height: 1.7;
}
.config-error {
  margin: 6px 0;
  color: #df6464;
  font-size: 12px;
  line-height: 1.6;
}
.table-cell-display-choice {
  margin: 16px 0 12px;
}
.table-cell-dialog .color-field {
  margin: 12px 0;
}
.table-config-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  justify-content: flex-end;
}
.table-editor-scroll {
  overflow: auto;
  max-height: 430px;
  margin: 12px 0;
}
.table-editor-grid {
  border-collapse: collapse;
  width: 100%;
}
.table-editor-grid th,
.table-editor-grid td {
  border: 1px solid var(--studio-border, #e6eaf1);
  padding: 6px;
  text-align: center;
  min-width: 90px;
}
.table-editor-grid thead {
  background: var(--studio-input, #f6f8fc);
  color: var(--studio-secondary, #63738e);
  font-size: 12px;
}
.table-editor-grid tbody tr:hover {
  background: var(--studio-hover, #f8faff);
}
.table-editor-grid button:not(.n-button) {
  border: 0;
  background: transparent;
  color: inherit;
  cursor: pointer;
  width: 100%;
  min-height: 30px;
}
</style>
