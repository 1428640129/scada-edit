<script setup lang="ts">
import { defineAsyncComponent, nextTick, onMounted, onBeforeUnmount, ref, shallowRef } from 'vue'
import { NButton, NSpin, NAlert } from 'naive-ui'
import { createLegacyApi } from '../core/legacy-api'
import { readConnection } from '../core/auth-session'
import {
  backendId,
  projectAddress,
  readProjectContext,
  rememberProjectContext,
  type ProjectContext,
} from '../core/project-context'
import { createProjectService } from '../core/project-service'
import { resolveTenantProject } from '../core/tenant-project'
import { isRecord } from '../core/point-protocol'
import type { StudioProject } from '../core/types'
import { useProjectStore } from '../stores/project'
import { useAuthStore } from '../stores/auth'
const ProjectManager = defineAsyncComponent(() => import('./ProjectManager.vue'))
const showProjects = ref(false)
const EditorShell = defineAsyncComponent(() => import('./EditorShell.vue'))
const RuntimePage = defineAsyncComponent(() => import('./RuntimePage.vue'))
const auth = useAuthStore(),
  store = useProjectStore()
const api = createLegacyApi(readConnection, () => auth.token, {
  onUnauthorized: auth.expire,
  cache: 'no-store',
})
const defaultApi = createLegacyApi(readConnection, () => auth.token, {
  onUnauthorized: auth.expire,
  timeoutMs: 1200,
  cache: 'no-store',
})
const service = createProjectService(api)
const context = shallowRef<ProjectContext>()
const runtimeProject = shallowRef<StudioProject>()
const busy = ref(true),
  error = ref('')
let generation = 0
function unwrap(value: unknown) {
  return isRecord(value) && 'data' in value ? value.data : value
}
function defaultContext(raw: unknown): ProjectContext | undefined {
  if (!isRecord(raw)) return undefined
  const projectId = backendId(raw.projectId, true),
    projectPageId = backendId(raw.projectPageId, true)
  return projectId || projectPageId ? { projectId, projectPageId, runtime: false } : undefined
}
async function readDefaultContext() {
  try {
    const current = defaultContext(unwrap(await defaultApi.request('/scada/getCurrentTenantProject')))
    if (current) return current
  } catch {
    /* Admin accounts can fall back to the project list, matching the management app. */
  }
  try {
    const first = (await defaultApi.list('/scada/list', {}, 1, 1)).rows[0]
    return defaultContext(first)
  } catch {
    return undefined
  }
}
async function load() {
  const current = ++generation
  busy.value = true
  error.value = ''
  // Unmount the previous editor and save its canvas before replacing the store.
  await nextTick()
  if (current !== generation) return
  try {
    let next = readProjectContext()
    context.value = next
    if (next.tenantId) {
      next = await resolveTenantProject(api, next, auth)
      if (current !== generation) return
      history.replaceState(null, '', projectAddress(next.projectId, next.projectPageId, next.runtime))
    }
    if (!next.tenantId && !next.projectId && !next.projectPageId && !next.runtime) {
      const fallback = await readDefaultContext()
      if (current !== generation) return
      if (fallback) {
        next = fallback
        if (fallback.projectId)
          history.replaceState(null, '', projectAddress(fallback.projectId, fallback.projectPageId, false))
      }
    }
    context.value = next
    if (next.projectId || next.projectPageId || next.runtime) {
      const project = await service.load(next)
      if (current !== generation) return
      if (next.runtime) runtimeProject.value = project
      else store.installRemote(project, next.projectPageId)
      const active = (next.runtime ? project : store.project).pages.find(
        (page) => page.id === (next.runtime ? project : store.project).activePageId,
      )
      rememberProjectContext(project.projectId!, active?.projectPageId)
    }
  } catch (cause) {
    if (current === generation) error.value = (cause as Error).message
  } finally {
    if (current === generation) busy.value = false
  }
}
async function openProject(projectId: string, pageId: string) {
  const address = projectAddress(projectId, pageId, false)
  showProjects.value = false
  history.pushState(null, '', address)
  await load()
}
// 切回已打开的发布页时重读服务器，更新菜单名称、顺序及页面内容。
function refreshPublishedPage() {
  if (context.value?.runtime && document.visibilityState === 'visible' && !busy.value)
    void load()
}
onMounted(() => {
  void load()
  window.addEventListener('popstate', load)
  window.addEventListener('hashchange', load)
  document.addEventListener('visibilitychange', refreshPublishedPage)
})
onBeforeUnmount(() => {
  generation++
  window.removeEventListener('popstate', load)
  window.removeEventListener('hashchange', load)
  document.removeEventListener('visibilitychange', refreshPublishedPage)
})
</script>
<template>
  <main v-if="busy || error" class="project-loading">
    <NSpin v-if="busy" size="large" description="正在读取项目页面…" />
    <section v-else>
      <h2>项目页面暂时无法打开</h2>
      <NAlert type="error" :show-icon="false">{{ error }}</NAlert>
      <p v-if="context?.projectId">项目 ID：{{ context.projectId }}</p>
      <p v-if="context?.projectPageId">页面 ID：{{ context.projectPageId }}</p>
      <p v-if="context?.runtime && error === '该页面尚未发布或已经下架'">
        请进入编辑器，点击「保存」自动发布页面，再登录发布端查看运行页面。
      </p>
      <NButton @click="load">重新读取</NButton>
      <NButton
        v-if="context?.runtime && context.projectId"
        tag="a"
        :href="projectAddress(context.projectId, context.projectPageId, false)"
        style="margin-left: 12px"
      >进入编辑器</NButton>
      <NButton v-if="!context?.runtime" style="margin-left: 12px" @click="showProjects = true"
        >项目管理</NButton
      >
    </section>
  </main>
  <RuntimePage v-else-if="context?.runtime && runtimeProject" :project="runtimeProject" />
  <EditorShell v-else />
  <ProjectManager
    v-if="showProjects"
    v-model:show="showProjects"
    :current-project-id="store.project.projectId"
    @open="openProject"
  />
</template>
<style scoped>
.project-loading {
  min-height: 100dvh;
  display: grid;
  place-items: center;
  background: var(--studio-bg, #eef2f8);
}
section {
  width: min(540px, 90vw);
  padding: 28px;
  background: var(--studio-panel, white);
  border-radius: 12px;
}
p {
  overflow-wrap: anywhere;
  color: #8b97ab;
}
</style>
