import type { createLegacyApi } from './legacy-api'
import { backendId, type ProjectContext } from './project-context'
import { isRecord } from './point-protocol'

function unwrap(value: unknown) {
  return isRecord(value) && 'data' in value ? value.data : value
}

// A management token identifies the account, not the tenant selected there.
// Resolve the selected tenant before any project/page reads or local drafts.
export async function resolveTenantProject(
  api: ReturnType<typeof createLegacyApi>,
  context: ProjectContext,
  user: { tenantId: string; roles: string[] },
): Promise<ProjectContext> {
  const tenantId = context.tenantId
  if (!tenantId) return context
  let mappedProject = ''
  if (user.roles.includes('superadmin')) {
    const data = unwrap(await api.request('/scada/getProjectAllTenant'))
    const choices = isRecord(data) && Array.isArray(data.voList) ? data.voList.filter(isRecord) : []
    const selected = choices.find(item => String(item.tenantId) === tenantId)
    if (choices.length && !selected) throw Error('当前账号无权访问后台选择的租户')
    mappedProject = backendId(selected?.projectId, true)
    await api.request('/system/tenant/dynamic/' + encodeURIComponent(tenantId))
  } else if (user.tenantId !== tenantId) {
    throw Error('当前账号无权访问后台选择的租户')
  }
  const current = unwrap(await api.request('/scada/getCurrentTenantProject'))
  if (isRecord(current) && current.tenantId !== undefined && String(current.tenantId) !== tenantId)
    throw Error('后台当前项目与所选租户不一致，请从后台重新进入编辑器')
  const currentProject = isRecord(current) ? backendId(current.projectId, true) : ''
  if (mappedProject && currentProject && mappedProject !== currentProject)
    throw Error('后台当前项目与所选租户不一致，请从后台重新进入编辑器')
  const projectId = currentProject || mappedProject
  if (!projectId) throw Error('后台选择的租户尚未配置组态项目')
  if (context.projectId && context.projectId !== projectId)
    throw Error('入口项目与后台所选租户不一致，请从后台重新进入编辑器')
  return { ...context, projectId }
}
