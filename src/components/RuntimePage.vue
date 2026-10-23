<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useMessage } from 'naive-ui'
import { useEditor } from '../core/useEditor'
import { syncProjectAddress } from '../core/project-context'
import { notifyPublishHost } from '../core/auth-session'
import type { StudioProject } from '../core/types'
const props = defineProps<{ project: StudioProject }>()
const message = useMessage()
const canvas = ref<HTMLDivElement>()
const activeId = ref(props.project.activePageId)
const available = computed(() => props.project.pages.filter((page) => !page.remote?.unavailable))
const error = ref('')
const editor = useEditor(() => {}, {
  published: true,
  previewPadding: 0,
  hidePreviewGrid: true,
  notify: (text, failed) => (failed ? message.error(text) : message.info(text)),
  navigate: navigate,
  navigation: () => ({ currentPageId: activeId.value, pages: props.project.pages.map(p => ({ id: p.id, name: p.name, projectPageId: p.projectPageId, unavailable: !!p.remote?.unavailable })) }),
})
function navigate(id: string) {
  const next = available.value.find((page) => page.id === id || page.projectPageId === id)
  if (!next) {
    message.error('目标页面尚未发布或不可访问')
    return
  }
  if (next.id === activeId.value && editor.preview.value) return
  if (editor.preview.value) editor.togglePreview()
  activeId.value = next.id
  editor.open(next.data, false, next.settings)
  editor.togglePreview()
  syncProjectAddress(props.project.projectId!, next.projectPageId)
  if (next.projectPageId) notifyPublishHost('scada:page-changed', { projectId: props.project.projectId!, projectPageId: next.projectPageId })
}
onMounted(() => {
  try {
    editor.mount(canvas.value!)
    navigate(activeId.value)
  } catch (cause) {
    error.value = (cause as Error).message
  }
})
</script>
<template>
  <main class="published-runtime" data-testid="published-runtime">
    <div class="runtime-canvas-wrap">
      <div
        ref="canvas"
        class="meta2d-canvas"
        :class="{ 'is-pan-ready': editor.panReady.value, 'is-panning': editor.panning.value }"
        data-testid="runtime-canvas"
      />
      <div v-if="error" class="canvas-error">
        <h3>页面无法运行</h3>
        <p>{{ error }}</p>
      </div>
    </div>
  </main>
</template>
<style scoped>
.published-runtime {
  height: 100dvh;
  display: flex;
  flex-direction: column;
  background: #fff;
}
.runtime-canvas-wrap {
  position: relative;
  flex: 1;
  min-height: 0;
}
</style>
