<script setup lang="ts">
import { useDraftClose } from '../core/useUnsavedClose'
import { computed, ref, watch } from 'vue'
import { NModal, NButton, NInput, NCheckbox, NAlert, NTag, NSwitch, useMessage } from 'naive-ui'
import AppIcon from './AppIcon.vue'
import { useAuthStore } from '../stores/auth'
import { readConnection } from '../core/auth-session'
import { createLegacyApi } from '../core/legacy-api'
import { createProjectService } from '../core/project-service'
import { projectAddress } from '../core/project-context'
import type { StudioProject } from '../core/types'
const props = defineProps<{ show: boolean; project: StudioProject; persist: () => void }>()
const emit = defineEmits<{ 'update:show': [value: boolean] }>()
const auth = useAuthStore(),
  message = useMessage()
const service = createProjectService(
  createLegacyApi(readConnection, () => auth.token, { onUnauthorized: auth.expire }),
)
const projectId = ref(''),
  selected = ref<string[]>([]),
  error = ref(''),
  busy = ref(false),
  complete = ref(false)
const setDefault = ref(false)
const revision = ref(0)
function persist() {
  props.persist()
  revision.value++
}
const selectable = computed(() => props.project.pages.filter((page) => !page.remote?.unavailable))
const selectedPages = computed(
  () => (revision.value, props.project.pages.filter((page) => selected.value.includes(page.id))),
)
const all = computed(
  () =>
    selectable.value.length > 0 &&
    selectable.value.every((page) => selected.value.includes(page.id)),
)
const published = computed(
  () => (
    revision.value,
    props.project.pages.filter((page) => page.projectPageId && page.remote?.deployStatus === '1')
  ),
)
const canUnpublish = computed(
  () =>
    selectedPages.value.length > 0 &&
    selectedPages.value.every((page) => page.projectPageId && page.remote?.deployStatus === '1'),
)
watch(
  () => props.show,
  (show) => {
    if (!show) return
    projectId.value = props.project.projectId ?? ''
    const current = props.project.pages.find((page) => page.id === props.project.activePageId)
    selected.value = current && !current.remote?.unavailable ? [current.id] : []
    setDefault.value = false
    revision.value++
    error.value = ''
    complete.value = false
  },
)
function select(id: string, checked: boolean) {
  selected.value = checked
    ? [...new Set([...selected.value, id])]
    : selected.value.filter((value) => value !== id)
  complete.value = false
}
const publishClose = useDraftClose(() => props.show, () => ({ projectId: projectId.value, selected: selected.value, setDefault: setDefault.value }), () => emit('update:show', false), { blocked: () => busy.value })
function close(value: boolean) {
  if (!value) publishClose.requestClose()
}
async function publish() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  complete.value = false
  try {
    const pages = await service.publish(props.project, selected.value, projectId.value, persist)
    complete.value = true
    if (setDefault.value) {
      const page = pages.find((page) => page.id === props.project.activePageId) ?? pages[0]!
      try {
        await service.setDefault(props.project, page, persist)
      } catch (cause) {
        error.value = '页面已发布，但默认页设置失败：' + (cause as Error).message
      }
    }
    publishClose.markSaved()
    message.success('已发布 ' + pages.length + ' 张画布')
  } catch (cause) {
    error.value = (cause as Error).message
  } finally {
    busy.value = false
  }
}
async function unpublish() {
  if (busy.value) return
  busy.value = true
  error.value = ''
  complete.value = false
  try {
    await service.unpublish(props.project, selected.value, persist)
    message.success('所选页面已下架')
  } catch (cause) {
    error.value = (cause as Error).message
  } finally {
    busy.value = false
  }
}
async function copy(id: string) {
  try {
    await navigator.clipboard.writeText(projectAddress(props.project.projectId!, id))
    message.success('访问链接已复制')
  } catch {
    message.error('复制失败，请右键复制访问链接')
  }
}
</script>
<template>
  <NModal
    :show="show"
    preset="card"
    title="发布页面"
    class="publish-dialog"
    :mask-closable="!busy"
    :close-on-esc="!busy"
    :closable="!busy"
    style="width: 820px; max-width: calc(100vw - 40px)"
    @update:show="close"
  >
    <p class="publish-intro">
      将所选画布保存并发布到原系统。已有页面沿用原页面 ID，新画布由后台分配 ID。
    </p>
    <label class="field-label">项目 ID（projectId）</label>
    <NInput
      v-model:value="projectId"
      :readonly="!!project.projectId"
      :disabled="busy"
      placeholder="填写原系统的项目 ID"
      :input-props="{ 'aria-label': '发布项目 ID' }"
    />
    <div class="publish-selection">
      <NCheckbox
        :checked="all"
        :indeterminate="selected.length > 0 && !all"
        :disabled="busy"
        @update:checked="selected = $event ? selectable.map((page) => page.id) : []"
        >全选画布</NCheckbox
      >
      <span>已选 {{ selected.length }} / {{ project.pages.length }}</span>
    </div>
    <div class="publish-pages">
      <div v-for="page in project.pages" :key="page.id" class="publish-row">
        <NCheckbox
          :checked="selected.includes(page.id)"
          :disabled="busy || !!page.remote?.unavailable"
          :aria-label="'发布画布 ' + page.name"
          @update:checked="select(page.id, $event)"
        />
        <div class="publish-page-name">
          <strong>{{ page.name }}</strong>
          <code>页面 ID：{{ page.projectPageId || '发布时分配' }}</code>
          <small v-if="page.remote?.unavailable" class="publish-page-error">{{
            page.remote.unavailable
          }}</small>
        </div>
        <NTag
          :type="page.remote?.deployStatus === '1' ? 'success' : 'default'"
          size="small"
          :bordered="false"
        >
          {{
            page.remote?.deployStatus === '1'
              ? page.localDraft
                ? '已发布 · 有本地修改'
                : '已发布'
              : '未发布'
          }}
        </NTag>
      </div>
    </div>
    <label class="publish-default">
      <span>发布后设为项目默认页面</span>
      <NSwitch v-model:value="setDefault" :disabled="busy" aria-label="发布后设为默认页面" />
    </label>
    <p v-if="setDefault && selectedPages.length" class="muted-description">
      默认页：{{
        (selectedPages.find((page) => page.id === project.activePageId) ?? selectedPages[0])?.name
      }}
    </p>
    <p class="muted-description">
      多页跳转时，请同时发布事件指向的目标画布。访问链接沿用原系统登录认证。
    </p>
    <NAlert v-if="error" type="error" :show-icon="false">{{ error }}</NAlert>
    <NAlert v-else-if="complete" type="success" :show-icon="false"
      >发布成功，可通过下方链接访问。</NAlert
    >
    <div v-if="published.length && project.projectId" class="published-links">
      <div v-for="page in published" :key="page.id">
        <a :href="projectAddress(project.projectId, page.projectPageId!)">访问：{{ page.name }}</a>
        <NButton size="tiny" quaternary @click="copy(page.projectPageId!)">复制链接</NButton>
      </div>
    </div>
    <template #footer>
      <div class="publish-actions">
        <NButton :disabled="busy || !canUnpublish" @click="unpublish">下架所选页面</NButton>
        <span />
        <NButton :disabled="busy" @click="close(false)">关闭</NButton>
        <NButton
          type="primary"
          :loading="busy"
          :disabled="busy || !selected.length || !projectId.trim()"
          @click="publish"
        >
          <template #icon><AppIcon name="publish" :size="16" /></template>发布所选页面
        </NButton>
      </div>
    </template>
  </NModal>
</template>
<style scoped>
.publish-intro {
  margin-top: 0;
  color: #8b97ab;
  line-height: 1.8;
}
.publish-selection,
.publish-default,
.publish-actions,
.published-links > div {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.publish-selection {
  margin: 20px 0 10px;
  color: #8b97ab;
}
.publish-pages {
  max-height: 330px;
  overflow: auto;
  border: 1px solid #8b97ab30;
  border-radius: 8px;
}
.publish-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px;
  border-bottom: 1px solid #8b97ab20;
}
.publish-page-name {
  flex: 1;
  min-width: 0;
}
.publish-page-name strong,
.publish-page-name code,
.publish-page-error {
  display: block;
  overflow-wrap: anywhere;
}
.publish-page-name code {
  color: #8b97ab;
  font-size: 11px;
  margin-top: 5px;
}
.publish-page-error {
  color: #d67d68;
  font-size: 11px;
  margin-top: 6px;
}
.publish-default {
  margin-top: 20px;
}
.publish-actions > span {
  flex: 1;
}
.published-links {
  margin-top: 18px;
}
.published-links a {
  color: #678eea;
}
</style>
