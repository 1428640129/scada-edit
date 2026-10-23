import { ref } from 'vue'
import { defineStore } from 'pinia'
import { createLegacyApi, UnauthorizedError } from '../core/legacy-api'
import { readConnection } from '../core/auth-session'
import { useAuthStore } from './auth'
import { backendId } from '../core/project-context'
import { isRecord } from '../core/point-protocol'
import { imageSource, materialRow, loadMaterialImage, type Material } from '../core/materials'

interface FolderState {
  path: { id: string; name: string }[]
  rows: Material[]
  loading: boolean
  error: string
  revision: number
}
export const useMaterialsStore = defineStore('materials', () => {
  const auth = useAuthStore()
  const api = createLegacyApi(readConnection, () => auth.token, { onUnauthorized: auth.expire })
  const categories = ref<{ id: string; name: string }[]>([])
  const folders = ref<Record<string, FolderState>>({})
  const resources = ref<Record<string, Material>>({})
  const loading = ref(false)
  const loaded = ref(false)
  const error = ref('')
  let generation = 0
  auth.onSessionEnd(() => {
    generation++
    categories.value = []
    folders.value = {}
    resources.value = {}
    loaded.value = loading.value = false
    error.value = ''
  })
  async function loadFolder(id: string, path: FolderState['path'] = []) {
    const generationAtStart = generation
    if (!folders.value[id])
      folders.value[id] = { path: [], rows: [], loading: false, error: '', revision: 0 }
    const state = folders.value[id]!
    const revision = ++state.revision
    state.path = path
    state.loading = true
    state.error = ''
    state.rows = []
    try {
      const rows = await api.all('/resource/list', {
        classificationId: id,
        parentId: path.at(-1)?.id ?? -1,
      })
      if (generation !== generationAtStart || state.revision !== revision) return
      state.rows = rows.map(materialRow)
      for (const item of state.rows) if (!item.folder) resources.value[item.id] = item
    } catch (cause) {
      if (generation === generationAtStart && state.revision === revision)
        state.error = cause instanceof Error ? cause.message : '素材加载失败'
    } finally {
      if (generation === generationAtStart && state.revision === revision) state.loading = false
    }
  }
  async function loadCategories(force = false) {
    if (loading.value || (loaded.value && !force)) return
    const generationAtStart = ++generation
    loading.value = true
    error.value = ''
    try {
      const rows = await api.all('/resourceClassification/list', { classificationType: '1' })
      if (generationAtStart !== generation) return
      categories.value = rows.map((row) => ({
        id: backendId(row.classificationId),
        name: String(row.classificationName || '未命名分类'),
      }))
      folders.value = {}
      loaded.value = true
      // Limit parallel requests when the backend has many classifications.
      const remaining = [...categories.value]
      await Promise.all(
        Array.from({ length: Math.min(4, remaining.length) }, async () => {
          while (generationAtStart === generation && remaining.length) {
            const category = remaining.shift()!
            await loadFolder(category.id)
          }
        }),
      )
    } catch (cause) {
      if (generationAtStart === generation) {
        loaded.value = false
        error.value = cause instanceof Error ? cause.message : '素材分类加载失败'
      }
    } finally {
      if (generationAtStart === generation) loading.value = false
    }
  }
  async function resolveUrls(ids: string[]) {
    const result = new Map<string, string>()
    const unique = [...new Set(ids.filter(Boolean))]
    for (let start = 0; start < unique.length; start += 100) {
      const batch = unique.slice(start, start + 100)
      const response = await api.request(
        '/resource/oss/listByIds/' + batch.map(encodeURIComponent).join(','),
      )
      const rows =
        isRecord(response) && Array.isArray(response.data) ? response.data.filter(isRecord) : []
      const hasIds = rows.some((row) => row.id != null || row.ossId != null)
      batch.forEach((id, index) => {
        const row = hasIds ? rows.find((row) => String(row.id ?? row.ossId) === id) : rows[index]
        const url = imageSource(row?.url)
        if (url) result.set(id, url)
      })
    }
    return result
  }
  async function image(id: string) {
    const item = resources.value[id]
    if (!item || item.folder) throw new Error('素材不存在，请刷新素材列表')
    let url = item.url
    if (item.ossId) {
      try {
        url = (await resolveUrls([item.ossId])).get(item.ossId) || url
      } catch (cause) {
        if (cause instanceof UnauthorizedError || !url) throw cause
      }
    }
    return loadMaterialImage(item, url)
  }
  return {
    categories,
    folders,
    resources,
    loading,
    loaded,
    error,
    loadCategories,
    loadFolder,
    resolveUrls,
    image,
  }
})
