<script setup lang="ts">
import { useDraftClose, useUnsavedClose } from '../core/useUnsavedClose'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import {
  NModal,
  NButton,
  NInput,
  NSelect,
  NTag,
  NAlert,
  NSpin,
  NEmpty,
  NPagination,
  NDropdown,
  useMessage,
  useDialog,
} from 'naive-ui'
import AppIcon from './AppIcon.vue'
import { createLegacyApi } from '../core/legacy-api'
import { readConnection } from '../core/auth-session'
import { useAuthStore } from '../stores/auth'
import {
  createProjectCatalog,
  emptyProjectForm,
  projectForm,
  type CatalogProject,
} from '../core/project-catalog'

const props = defineProps<{ show: boolean; currentProjectId?: string }>()
const emit = defineEmits<{
  'update:show': [value: boolean]
  open: [projectId: string, pageId: string]
}>()
const auth = useAuthStore(),
  message = useMessage(),
  dialog = useDialog()
const service = createProjectCatalog(
  createLegacyApi(readConnection, () => auth.token, { onUnauthorized: auth.expire }),
)
const rows = ref<CatalogProject[]>([]),
  total = ref(0),
  page = ref(1)
const search = ref(''),
  typeFilter = ref<string | null>(null),
  deployFilter = ref<string | null>(null)
const query = ref({ name: '', projectType: '', deployStatus: '' })
const loading = ref(false),
  saving = ref(false),
  error = ref(''),
  notice = ref('')
const editing = ref(false),
  original = ref<Record<string, unknown>>()
const form = ref(emptyProjectForm()),
  formError = ref('')
const typeOptions = [
  { label: '组态项目', value: '0' },
  { label: '大屏项目', value: '1' },
]
const enableOptions = [
  { label: '启用', value: '0' },
  { label: '禁用', value: '1' },
]
const deployOptions = [
  { label: '已发布', value: '0' },
  { label: '未发布', value: '1' },
]
const title = computed(() =>
  editing.value ? (original.value ? '编辑项目' : '新建项目') : '项目管理',
)
let generation = 0,
  alive = true
onBeforeUnmount(() => {
  alive = false
  generation++
})
watch(
  () => props.show,
  (show) => {
    generation++
    if (!show) return
    editing.value = false
    notice.value = ''
    formError.value = ''
    void load()
  },
  { immediate: true },
)
async function load() {
  const epoch = ++generation
  loading.value = true
  error.value = ''
  try {
    const result = await service.list(query.value, page.value)
    if (!alive || epoch !== generation) return
    rows.value = result.rows
    total.value = result.total
    const last = Math.max(1, Math.ceil(total.value / 12))
    if (page.value > last) {
      page.value = last
      await load()
    }
  } catch (cause) {
    if (alive && epoch === generation) {
      error.value = (cause as Error).message
      rows.value = []
    }
  } finally {
    if (alive && epoch === generation) loading.value = false
  }
}
function find() {
  query.value = {
    name: search.value.trim(),
    projectType: typeFilter.value ?? '',
    deployStatus: deployFilter.value ?? '',
  }
  page.value = 1
  void load()
}
function paginate(value: number) {
  page.value = value
  void load()
}
const projectClose = useDraftClose(() => props.show && editing.value, () => form.value, () => emit('update:show', false), { blocked: () => saving.value })
const projectBack = useUnsavedClose(() => projectClose.dirty.value, () => {
  editing.value = false
  void load()
}, { blocked: () => saving.value })
function close(value: boolean) {
  if (!value) projectClose.requestClose()
}
function create() {
  generation++
  loading.value = false
  original.value = undefined
  form.value = emptyProjectForm()
  formError.value = ''
  editing.value = true
}
async function edit(row: CatalogProject) {
  if (saving.value) return
  const epoch = ++generation
  loading.value = true
  error.value = ''
  try {
    const record = await service.detail(row.projectId)
    if (!alive || epoch !== generation) return
    original.value = record
    form.value = projectForm(record)
    formError.value = ''
    editing.value = true
  } catch (cause) {
    if (alive && epoch === generation) error.value = (cause as Error).message
  } finally {
    if (alive && epoch === generation) loading.value = false
  }
}
function back() {
  projectBack.requestClose()
}
async function submit() {
  if (saving.value) return
  if (!form.value.name.trim()) {
    formError.value = '请填写项目名称'
    return
  }
  saving.value = true
  formError.value = ''
  const updating = !!original.value
  try {
    await service.save(form.value, original.value)
    if (!alive) return
    editing.value = false
    notice.value = updating ? '项目信息已保存。' : '项目已创建，点击「进入设计」开始编辑。'
    if (!updating) {
      search.value = ''
      typeFilter.value = null
      deployFilter.value = null
      query.value = { name: '', projectType: '', deployStatus: '' }
      page.value = 1
    }
    await load()
  } catch (cause) {
    if (alive) formError.value = (cause as Error).message
  } finally {
    if (alive) saving.value = false
  }
}
function options(row: CatalogProject) {
  const list = []
  if (['0', '1'].includes(row.enableStatus))
    list.push({ key: 'enable', label: row.enableStatus === '0' ? '禁用项目' : '启用项目' })
  if (['0', '1'].includes(row.deployStatus))
    list.push({ key: 'deploy', label: row.deployStatus === '0' ? '取消项目发布' : '发布项目' })
  list.push({
    key: 'remove',
    label: '删除项目',
    disabled: row.projectId === props.currentProjectId,
  })
  return list
}
function action(key: string, row: CatalogProject) {
  if (saving.value) return
  const label = options(row).find((item) => item.key === key)?.label
  if (!label || (key === 'remove' && row.projectId === props.currentProjectId)) return
  dialog.warning({
    title: label,
    content:
      key === 'remove'
        ? '删除“' + row.name + '”及其后台内容？此操作无法撤销。'
        : '确认' + label + '“' + row.name + '”？',
    positiveText: '确认',
    negativeText: '取消',
    onPositiveClick: async () => {
      if (!alive || saving.value) return false
      saving.value = true
      try {
        if (key === 'remove') await service.remove(row.projectId)
        else
          await service.status(
            row.projectId,
            key as 'enable' | 'deploy',
            (key === 'enable' ? row.enableStatus : row.deployStatus) === '0' ? '1' : '0',
          )
        if (!alive) return
        message.success(label + '成功')
        await load()
      } catch (cause) {
        if (alive) message.error((cause as Error).message)
        return false
      } finally {
        if (alive) saving.value = false
      }
    },
  })
}
</script>

<template>
  <NModal
    :show="show"
    preset="card"
    :title="title"
    class="project-manager"
    style="width: 1060px; max-width: calc(100vw - 48px)"
    :mask-closable="false"
    :closable="!saving"
    :close-on-esc="!saving"
    @update:show="close"
  >
    <template v-if="editing">
      <form class="project-form" aria-label="项目信息" @submit.prevent="submit">
        <NAlert v-if="formError" class="full" type="error" :show-icon="false">{{
          formError
        }}</NAlert>
        <label
          ><span>项目名称 <span class="required">*</span></span>
          <NInput
            v-model:value="form.name"
            :input-props="{ 'aria-label': '项目名称' }"
            placeholder="请输入项目名称"
            :disabled="saving"
            autofocus
          />
        </label>
        <label
          >项目类型
          <NSelect
            v-model:value="form.projectType"
            aria-label="项目类型"
            :options="typeOptions"
            :disabled="saving"
          />
        </label>
        <label
          >启用状态
          <NSelect
            v-model:value="form.enableStatus"
            aria-label="启用状态"
            :options="enableOptions"
            :disabled="saving"
          />
        </label>
        <label
          >发布状态
          <NSelect
            v-model:value="form.deployStatus"
            aria-label="发布状态"
            :options="deployOptions"
            :disabled="saving"
          />
        </label>
        <label class="full"
          >部署信息
          <NInput
            v-model:value="form.deployInfo"
            type="textarea"
            :input-props="{ 'aria-label': '部署信息' }"
            placeholder="填写部署说明（选填）"
            :autosize="{ minRows: 2, maxRows: 4 }"
            :disabled="saving"
          />
        </label>
        <label class="full"
          >备注
          <NInput
            v-model:value="form.remark"
            type="textarea"
            :input-props="{ 'aria-label': '项目备注' }"
            placeholder="填写项目说明（选填）"
            :autosize="{ minRows: 2, maxRows: 4 }"
            :disabled="saving"
          />
        </label>
        <p class="form-hint full">项目内的画布在设计完成后，通过编辑器顶部「保存」同步到后台。</p>
        <div class="form-actions full">
          <NButton :disabled="saving" @click="back">返回列表</NButton>
          <NButton type="primary" attr-type="submit" :loading="saving">{{
            original ? '保存项目' : '创建项目'
          }}</NButton>
        </div>
      </form>
    </template>
    <template v-else>
      <form class="project-toolbar" @submit.prevent="find">
        <NInput
          v-model:value="search"
          :input-props="{ 'aria-label': '搜索项目' }"
          placeholder="搜索项目名称"
          clearable
        >
          <template #prefix><AppIcon name="search" :size="16" /></template>
        </NInput>
        <NSelect
          v-model:value="typeFilter"
          aria-label="筛选项目类型"
          placeholder="全部类型"
          :options="typeOptions"
          clearable
        />
        <NSelect
          v-model:value="deployFilter"
          aria-label="筛选发布状态"
          placeholder="全部状态"
          :options="deployOptions"
          clearable
        />
        <NButton attr-type="submit" :disabled="saving">搜索</NButton>
        <NButton :disabled="saving || loading" @click="load">刷新</NButton>
        <NButton type="primary" :disabled="saving" @click="create"
          ><template #icon><AppIcon name="plus" :size="16" /></template>新建项目</NButton
        >
      </form>
      <NAlert v-if="notice" type="success" :show-icon="false" class="catalog-notice">{{
        notice
      }}</NAlert>
      <NAlert v-if="error" type="error" :show-icon="false" class="catalog-notice"
        >{{ error }} <NButton text @click="load">重新读取</NButton></NAlert
      >
      <NSpin :show="loading">
        <div class="project-list" aria-label="项目列表" :aria-busy="loading">
          <article
            v-for="row in rows"
            :key="row.projectId"
            class="project-card"
            :aria-label="'项目：' + row.name"
          >
            <div class="project-cover">
              <img
                v-if="row.thumbnailUrl"
                :src="row.thumbnailUrl"
                alt=""
                loading="lazy"
                @error="row.thumbnailUrl = ''"
              />
              <AppIcon v-else :name="row.projectType === '1' ? 'monitor' : 'layers'" :size="38" />
              <NTag
                v-if="row.projectId === currentProjectId"
                size="small"
                type="info"
                class="current-project"
                >当前项目</NTag
              >
            </div>
            <div class="project-card-body">
              <h3 :title="row.name">{{ row.name }}</h3>
              <div class="project-tags">
                <span>{{
                  row.projectType === '1'
                    ? '大屏项目'
                    : row.projectType === '0'
                    ? '组态项目'
                    : '项目'
                }}</span>
                <NTag
                  size="small"
                  :bordered="false"
                  :type="row.enableStatus === '0' ? 'success' : 'default'"
                  >{{
                    row.enableStatus === '0'
                      ? '启用'
                      : row.enableStatus === '1'
                      ? '禁用'
                      : '状态未知'
                  }}</NTag
                >
                <NTag
                  size="small"
                  :bordered="false"
                  :type="row.deployStatus === '0' ? 'info' : 'default'"
                  >{{
                    row.deployStatus === '0'
                      ? '已发布'
                      : row.deployStatus === '1'
                      ? '未发布'
                      : '状态未知'
                  }}</NTag
                >
              </div>
              <p class="project-remark" :title="row.remark">{{ row.remark || '暂无项目说明' }}</p>
              <div class="project-card-actions">
                <NButton
                  type="primary"
                  secondary
                  :disabled="loading || saving"
                  @click="emit('open', row.projectId, row.projectPageId)"
                  >进入设计</NButton
                >
                <NButton quaternary :disabled="loading || saving" @click="edit(row)"
                  >编辑信息</NButton
                >
                <NDropdown
                  trigger="click"
                  :options="options(row)"
                  @select="(key: string) => action(key, row)"
                >
                  <NButton
                    quaternary
                    :disabled="loading || saving"
                    :aria-label="row.name + '的更多操作'"
                    >···</NButton
                  >
                </NDropdown>
              </div>
            </div>
          </article>
          <NEmpty
            v-if="!loading && !rows.length && !error"
            class="project-empty"
            description="暂无项目，可以新建项目开始设计"
          />
        </div>
      </NSpin>
      <footer class="project-pagination">
        <span>共 {{ total }} 个项目</span>
        <NPagination
          :page="page"
          :page-size="12"
          :item-count="total"
          :disabled="saving || loading"
          @update:page="paginate"
        />
      </footer>
    </template>
  </NModal>
</template>

<style scoped>
.project-toolbar {
  display: grid;
  grid-template-columns: minmax(160px, 1fr) 130px 130px auto auto auto;
  gap: 10px;
  margin-bottom: 20px;
}
.catalog-notice {
  margin-bottom: 16px;
}
.project-list {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 18px;
  max-height: min(62vh, 690px);
  min-height: 230px;
  overflow-y: auto;
  padding: 2px;
}
.project-card {
  border: 1px solid var(--studio-border, #e5e9f1);
  border-radius: 12px;
  overflow: hidden;
}
.project-cover {
  height: 112px;
  position: relative;
  display: grid;
  place-items: center;
  background: var(--studio-bg, #f3f6fc);
  color: #6683bf;
}
.project-cover img {
  width: 100%;
  height: 112px;
  object-fit: cover;
}
.current-project {
  position: absolute;
  top: 10px;
  right: 10px;
}
.project-card-body {
  padding: 16px;
}
h3 {
  margin: 0 0 10px;
  font-size: 16px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.project-tags {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
}
.project-remark {
  margin: 12px 0 18px;
  opacity: 0.65;
  height: 20px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.project-card-actions {
  display: flex;
  align-items: center;
  gap: 4px;
}
.project-card-actions > :last-child {
  margin-left: auto;
}
.project-empty {
  grid-column: 1 / -1;
  align-self: center;
}
.project-pagination {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-top: 20px;
}
.project-form {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 20px 24px;
  max-width: 780px;
  margin: 8px auto;
  max-height: 70vh;
  overflow: auto;
}
.project-form label {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.project-form .full {
  grid-column: 1 / -1;
}
.required {
  color: #d84d4d;
  display: inline;
}
.form-actions {
  display: flex;
  justify-content: flex-end;
  gap: 12px;
}
.form-hint {
  margin: 0;
  opacity: 0.65;
}
@media (max-width: 900px) {
  .project-list {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .project-toolbar {
    grid-template-columns: 1fr 1fr 1fr;
  }
}
@media (max-width: 600px) {
  .project-list,
  .project-form {
    grid-template-columns: 1fr;
  }
  .project-toolbar {
    grid-template-columns: 1fr 1fr;
  }
}
</style>
