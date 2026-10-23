import type { createLegacyApi } from './legacy-api'
import { backendId } from './project-context'
import { isRecord } from './point-protocol'

export interface CatalogProject {
  projectId: string
  projectPageId: string
  name: string
  projectType: string
  enableStatus: string
  deployStatus: string
  remark: string
  thumbnailUrl: string
}
export interface ProjectForm {
  name: string
  projectType: string
  enableStatus: string
  deployStatus: string
  deployInfo: string
  remark: string
}
export const emptyProjectForm = (): ProjectForm => ({
  name: '',
  projectType: '0',
  enableStatus: '0',
  deployStatus: '1',
  deployInfo: '',
  remark: '',
})
function unwrap(value: unknown) {
  return isRecord(value) && 'data' in value ? value.data : value
}
function text(value: unknown, fallback = '') {
  return typeof value === 'string' || typeof value === 'number' ? String(value) : fallback
}
export function projectForm(record: Record<string, unknown>): ProjectForm {
  const defaults = emptyProjectForm()
  return Object.fromEntries(
    Object.entries(defaults).map(([key, value]) => [key, text(record[key], value)]),
  ) as unknown as ProjectForm
}
export function createProjectCatalog(api: ReturnType<typeof createLegacyApi>) {
  async function list(query: Record<string, string>, page = 1) {
    const result = await api.list('/scada/list', query, page, 12)
    return {
      total: result.total,
      rows: result.rows.map(
        (row): CatalogProject => ({
          projectId: backendId(row.projectId),
          projectPageId: backendId(row.projectPageId, true),
          name: text(row.name, '未命名项目'),
          projectType: text(row.projectType),
          enableStatus: text(row.enableStatus),
          deployStatus: text(row.deployStatus),
          remark: text(row.remark),
          thumbnailUrl:
            /^https?:\/\//i.test(text(row.thumbnailOssIdUrl)) ||
            /^\/(?!\/)/.test(text(row.thumbnailOssIdUrl))
              ? text(row.thumbnailOssIdUrl)
              : '',
        }),
      ),
    }
  }
  async function detail(id: string) {
    const data = unwrap(await api.request('/scada/' + backendId(id)))
    if (!isRecord(data) || backendId(data.projectId) !== backendId(id))
      throw new Error('项目详情返回异常，请重新读取')
    return data
  }
  async function save(form: ProjectForm, original?: Record<string, unknown>) {
    const payload: Record<string, unknown> = { ...form, name: form.name.trim() }
    if (!payload.name) throw new Error('请填写项目名称')
    for (const key of ['projectType', 'enableStatus', 'deployStatus'] as const)
      if (!['0', '1'].includes(form[key])) throw new Error('请选择有效的项目类型和状态')
    if (original) {
      payload.projectId = backendId(original.projectId)
      // Preserve existing project metadata; page contents still use /projectPage.
      for (const key of ['thumbnailOssId', 'componentInfo'])
        if (original[key] !== undefined) payload[key] = original[key]
    }
    return api.request('/scada', {}, payload, original ? 'PUT' : 'POST')
  }
  async function remove(id: string) {
    return api.request('/scada/' + backendId(id), {}, undefined, 'DELETE')
  }
  async function status(id: string, kind: 'enable' | 'deploy', value: string) {
    if (!['0', '1'].includes(value)) throw new Error('项目状态不正确')
    return api.request(
      kind === 'enable' ? '/scada/updateProjectStatus' : '/scada/updateDeployStatus',
      {},
      { ids: [backendId(id)], status: value },
    )
  }
  return { list, detail, save, remove, status }
}
