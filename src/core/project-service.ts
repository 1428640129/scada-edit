import type { createLegacyApi } from './legacy-api'
import { UnauthorizedError } from './legacy-api'
import { isRecord } from './point-protocol'
import { backendId, type ProjectContext } from './project-context'
import { blankData } from './demo'
import { legacyPageToMeta2d } from './legacy-page'
import { parseProject } from './project'
import { normalizeSettings } from './page-settings'
import { uid, type StudioPage, type StudioProject } from './types'

type Api = ReturnType<typeof createLegacyApi>
export interface PageRecord {
  projectId: string
  projectPageId: string
  projectPageName: string
  parentId: string
  orderNum: number
  type: string
  remark: string
  deployStatus: string
  componentInfo: string
}
function unwrap(response: unknown) {
  return isRecord(response) ? response.data : undefined
}
function record(raw: unknown, fallbackProject = ''): PageRecord {
  if (!isRecord(raw)) throw new Error('后台页面详情格式不正确')
  return {
    projectId: backendId(raw.projectId ?? fallbackProject),
    projectPageId: backendId(raw.projectPageId),
    projectPageName: String(raw.projectPageName ?? '未命名画布'),
    parentId: backendId(raw.parentId ?? '-1'),
    orderNum: Number.isFinite(Number(raw.orderNum)) ? Number(raw.orderNum) : 1,
    type: String(raw.type ?? '2'),
    remark: String(raw.remark ?? ''),
    deployStatus: String(raw.deployStatus ?? '0'),
    componentInfo:
      typeof raw.componentInfo === 'string'
        ? raw.componentInfo
        : raw.componentInfo
        ? JSON.stringify(raw.componentInfo)
        : '',
  }
}
export function pageTreeRows(value: unknown): Record<string, unknown>[] {
  const rows: Record<string, unknown>[] = [],
    seen = new Set<string>()
  function walk(raw: unknown, parent = '-1') {
    if (Array.isArray(raw)) {
      for (const item of raw) walk(item, parent)
      return
    }
    if (!isRecord(raw)) return
    const id = backendId(raw.projectPageId, true)
    if (id) {
      if (seen.has(id)) return
      seen.add(id)
      if (String(raw.type) === '2') rows.push({ ...raw, parentId: raw.parentId ?? parent })
      walk(raw.childrenList ?? raw.children, id)
    } else walk(raw.rows ?? raw.data ?? raw.childrenList, parent)
  }
  walk(value)
  if (rows.length > 100) throw new Error('当前编辑器最多打开 100 张画布')
  return rows.sort((a, b) => Number(a.orderNum ?? 0) - Number(b.orderNum ?? 0))
}
function remoteMeta(row: PageRecord) {
  return {
    parentId: row.parentId,
    orderNum: row.orderNum,
    remark: row.remark,
    deployStatus: row.deployStatus,
  }
}
function returnedPageRecord(raw: unknown, fallbackProject: string) {
  if (!isRecord(raw)) return undefined
  const row = record(raw, fallbackProject)
  return row.projectPageId ? row : undefined
}
function pageOrder(project: StudioProject, page: StudioPage) {
  return page.remote?.orderNum ?? project.pages.indexOf(page) + 1
}
function isBlankLegacyPage(raw: unknown) {
  return isRecord(raw) && Array.isArray(raw.json) && raw.json.length === 0
}
export function decodePage(row: PageRecord): StudioPage {
  let page: StudioPage
  if (!row.componentInfo.trim()) {
    page = { id: uid(), name: row.projectPageName, data: blankData() }
  } else {
    const raw: unknown = JSON.parse(row.componentInfo)
    if (isRecord(raw) && raw.schema === 'xutu-studio') {
      const project = parseProject(row.componentInfo)
      if (project.pages.length !== 1) throw new Error('后台页面内容应只包含一张画布')
      if (project.projectId && project.projectId !== row.projectId)
        throw new Error('页面内容的项目 ID 与后台记录不一致')
      page = project.pages[0]!
    } else if (isRecord(raw) && Array.isArray(raw.json) && raw.json.length === 0) {
      const cfg = isRecord(raw.canvasCfg) ? raw.canvasCfg : {}
      const settings = normalizeSettings({ width: cfg.width, height: cfg.height })
      page = {
        id: uid(),
        name: row.projectPageName,
        settings,
        data: { ...blankData(), width: settings.width, height: settings.height },
      }
    } else if (isRecord(raw)) {
      const legacy = legacyPageToMeta2d(raw)
      if (!legacy)
        throw new Error('该页面使用旧版组件格式，尚未转换为 Meta2d；原内容已保留，不能直接覆盖保存')
      page = {
        id: uid(),
        name: row.projectPageName,
        settings: legacy.settings,
        data: legacy.data,
      }
    } else
      throw new Error('该页面使用旧版组件格式，尚未转换为 Meta2d；原内容已保留，不能直接覆盖保存')
  }
  return {
    ...page,
    projectPageId: row.projectPageId,
    name: row.projectPageName,
    remote: remoteMeta(row),
    localDraft: false,
  }
}
function encodePage(project: StudioProject, page: StudioPage) {
  const { localDraft: _draft, remote: _remote, ...content } = page
  // Each backend page owns only its own design. Local IDs remain stable for event links.
  return JSON.stringify({
    schema: 'xutu-studio',
    version: 1,
    id: project.id,
    projectId: project.projectId,
    name: project.name,
    activePageId: page.id,
    pages: [content],
  })
}
export function createProjectService(api: Api) {
  async function projectInfo(id: string) {
    const raw = unwrap(await api.request('/scada/' + encodeURIComponent(backendId(id))))
    if (!isRecord(raw)) throw new Error('项目不存在或无权访问')
    if (raw.projectId !== undefined && backendId(raw.projectId) !== id)
      throw new Error('后台返回了不同的项目 ID')
    return raw
  }
  async function tree(projectId: string) {
    return pageTreeRows(unwrap(await api.request('/projectPage/getProjectPageTree', { projectId })))
  }
  async function detail(id: string) {
    const raw = unwrap(await api.request('/projectPage/' + encodeURIComponent(backendId(id))))
    if (raw === null || raw === undefined) throw new Error('页面不存在或当前账号无权访问，请检查页面 ID 和所选项目')
    const row = record(raw)
    if (row.projectPageId !== id || row.type !== '2') throw new Error('页面 ID 无效或指向了分组')
    return row
  }
  async function load(context: ProjectContext): Promise<StudioProject> {
    let projectId = context.projectId
    const canRecoverMissingRequested = !!projectId && !context.runtime
    let requested: PageRecord | undefined
    let skipRequestedPage = false
    if (context.projectPageId) {
      try {
        requested = await detail(context.projectPageId)
      } catch (cause) {
        if (!canRecoverMissingRequested || cause instanceof UnauthorizedError) throw cause
        skipRequestedPage = true
      }
    }
    if (requested && projectId && requested.projectId !== projectId)
      throw new Error('页面不属于当前项目，请检查 projectId 和 projectPageId')
    projectId ||= requested?.projectId ?? ''
    if (!projectId) throw new Error('请在地址中提供 projectId 或 projectPageId')
    const [info, rows] = await Promise.all([projectInfo(projectId), tree(projectId)])
    if (requested && !rows.some((row) => String(row.projectPageId) === requested.projectPageId))
      throw new Error('当前项目页面树中不存在该页面')
    if (context.runtime && requested?.deployStatus !== '1' && requested)
      throw new Error('该页面尚未发布或已经下架')
    const pages: StudioPage[] = []
    // Bound concurrency keeps large projects from flooding the existing API.
    for (let offset = 0; offset < rows.length; offset += 4) {
      const batch = await Promise.all(
        rows.slice(offset, offset + 4).map(async (raw) => {
          const rowId = backendId(raw.projectPageId)
          if (skipRequestedPage && rowId === context.projectPageId) return undefined
          let row: PageRecord
          try {
            row = requested?.projectPageId === rowId ? requested : await detail(rowId)
            if (row.projectId !== projectId) throw new Error('页面不属于当前项目')
          } catch (cause) {
            if (
              cause instanceof UnauthorizedError ||
              (rowId === context.projectPageId && !canRecoverMissingRequested)
            )
              throw cause
            return {
              id: 'remote-' + rowId,
              projectPageId: rowId,
              name: String(raw.projectPageName ?? '未命名画布'),
              data: blankData(),
              remote: {
                ...remoteMeta(record(raw, projectId)),
                unavailable: '页面读取失败：' + (cause as Error).message,
              },
            } satisfies StudioPage
          }
          if (context.runtime && row.deployStatus !== '1') return undefined
          try {
            return decodePage(row)
          } catch (cause) {
            return {
              id: 'remote-' + rowId,
              projectPageId: rowId,
              name: row.projectPageName,
              data: blankData(),
              remote: { ...remoteMeta(row), unavailable: (cause as Error).message },
            } satisfies StudioPage
          }
        }),
      )
      pages.push(...batch.filter((page): page is StudioPage => !!page))
    }
    if (context.runtime && !pages.length) throw new Error('当前项目没有已发布页面')
    if (!pages.length) pages.push({ id: uid(), name: '空白画布', data: blankData() })
    if (new Set(pages.map((page) => page.id)).size !== pages.length)
      throw new Error('后台画布标识重复，请检查复制页面的数据')
    const defaultId = backendId(info.projectPageId, true)
    const current =
      pages.find((page) => page.projectPageId === context.projectPageId) ??
      pages.find((page) => page.projectPageId === defaultId && (!context.runtime || !page.remote?.unavailable)) ??
      (context.runtime ? pages.find((page) => !page.remote?.unavailable) : undefined) ??
      pages[0]!
    if (context.runtime && current.remote?.unavailable) throw new Error(current.remote.unavailable)
    return {
      schema: 'xutu-studio',
      version: 1,
      id: 'remote-' + projectId,
      projectId,
      name: String(info.projectName ?? info.scadaName ?? info.name ?? '组态项目'),
      activePageId: current.id,
      defaultProjectPageId: defaultId,
      pages,
    }
  }
  function payload(project: StudioProject, page: StudioPage) {
    return {
      projectId: project.projectId,
      projectPageId: page.projectPageId || null,
      projectPageName: page.name,
      parentId: page.remote?.parentId ?? '-1',
      orderNum: page.remote?.orderNum ?? project.pages.indexOf(page) + 1,
      type: '2',
      remark: page.remote?.remark ?? '',
      componentInfo: encodePage(project, page),
    }
  }
  async function findCreated(project: StudioProject, page: StudioPage) {
    const candidates = await tree(project.projectId!)
    const matches: PageRecord[] = [],
      looseMatches: PageRecord[] = []
    for (const row of candidates) {
      const data = await detail(backendId(row.projectPageId))
      try {
        const content = JSON.parse(data.componentInfo)
        if (
          content.schema === 'xutu-studio' &&
          content.id === project.id &&
          content.pages?.length === 1 &&
          content.pages[0].id === page.id
        )
          matches.push(data)
        else if (
          isBlankLegacyPage(content) &&
          data.projectPageName === page.name &&
          data.orderNum === pageOrder(project, page)
        )
          looseMatches.push(data)
      } catch {
        /* Existing legacy pages are not candidates for a newly created design. */
      }
    }
    if (matches.length > 1) throw new Error('后台存在重复的页面创建结果，请检查页面列表')
    if (matches[0]) return matches[0]
    if (looseMatches.length > 1) throw new Error('后台存在重复的页面创建结果，请检查页面列表')
    return looseMatches[0]
  }
  async function savePages(
    project: StudioProject,
    ids: string[],
    targetProjectId: string,
    persist: () => void,
  ) {
    const projectId = backendId(targetProjectId)
    if (project.projectId && project.projectId !== projectId)
      throw new Error('已关联的项目不能更换项目 ID')
    const selected = project.pages.filter((page) => ids.includes(page.id))
    if (!selected.length) throw new Error('请至少选择一张画布')
    if (selected.some((page) => page.remote?.unavailable))
      throw new Error('无法保存未成功读取或未转换的页面')
    await projectInfo(projectId)
    // Validate ownership and format for all existing IDs before making any write.
    for (const page of selected) {
      if (!page.projectPageId) continue
      const row = await detail(page.projectPageId)
      if (row.projectId !== projectId) throw new Error('页面“' + page.name + '”不属于当前项目')
      decodePage(row)
      page.remote = remoteMeta(row)
    }
    project.projectId = projectId
    persist()
    for (const page of selected) {
      if (page.projectPageId) continue
      if (page.remote?.creationPending) {
        const recovered = await findCreated(project, page)
        if (!recovered) throw new Error('页面新建结果尚未确认，请稍后重试，避免重复创建')
        page.projectPageId = recovered.projectPageId
        page.remote = remoteMeta(recovered)
        persist()
        continue
      }
      page.remote = { ...page.remote, creationPending: true }
      persist()
      const result = unwrap(await api.request('/projectPage', {}, { ...payload(project, page), deployStatus: '0' }))
      const returned = returnedPageRecord(result, projectId)
      const rawId = returned?.projectPageId ?? (isRecord(result) ? result.pageId ?? result.id : result)
      let createdId = ''
      if (typeof rawId === 'string' || typeof rawId === 'number') createdId = backendId(rawId)
      let created = returned
      if (!created) created = createdId ? await detail(createdId) : await findCreated(project, page)
      if (!created || created.projectId !== projectId)
        throw new Error('页面已提交创建，但未能确认后台返回的页面 ID；请重试以核对创建结果')
      page.projectPageId = created.projectPageId
      page.remote = remoteMeta(created)
      persist()
    }
    const saved: string[] = []
    try {
      for (const page of selected) {
        // Save content first; the publish operation updates status only after all saves succeed.
        await api.request('/projectPage', {}, payload(project, page), 'PUT')
        page.localDraft = false
        saved.push(page.name)
        persist()
      }
    } catch (cause) {
      throw new Error(
        (saved.length ? '已保存“' + saved.join('、') + '”；' : '') +
          '保存未完成：' +
          (cause as Error).message,
      )
    }
    persist()
    return selected
  }
  async function publish(
    project: StudioProject,
    ids: string[],
    targetProjectId: string,
    persist: () => void,
  ) {
    const pages = await savePages(project, ids, targetProjectId, persist)
    try {
      await api.request(
        '/projectPage/updateProjectPageStatus',
        {},
        { ids: pages.map((page) => page.projectPageId), deployStatus: '1' },
        'PUT',
      )
      // Only offer runtime links once the backend confirms publication.
      for (const page of pages) {
        const row = await detail(page.projectPageId!)
        if (row.projectId !== project.projectId) throw new Error('页面不属于当前项目')
        page.remote = remoteMeta(row)
        if (row.deployStatus !== '1') throw new Error('后台尚未确认发布，请稍后重试')
        page.remote.publishedAt = new Date().toISOString()
      }
    } catch (cause) {
      persist()
      throw new Error('页面内容已保存，但发布状态更新失败：' + (cause as Error).message)
    }
    persist()
    return pages
  }
  async function unpublish(project: StudioProject, ids: string[], persist: () => void) {
    const pages = project.pages.filter((page) => ids.includes(page.id))
    if (!project.projectId || !pages.length || pages.some((page) => !page.projectPageId))
      throw new Error('请选择已关联的页面')
    for (const page of pages) {
      const row = await detail(page.projectPageId!)
      if (row.projectId !== project.projectId) throw new Error('页面不属于当前项目')
    }
    await api.request(
      '/projectPage/updateProjectPageStatus',
      {},
      { ids: pages.map((page) => page.projectPageId), deployStatus: '0' },
      'PUT',
    )
    for (const page of pages) page.remote = { ...page.remote, deployStatus: '0' }
    persist()
  }
  async function setDefault(project: StudioProject, page: StudioPage, persist: () => void) {
    if (!project.projectId || !page.projectPageId) throw new Error('请先保存页面')
    await api.request(
      '/scada/setDefaultPage',
      {},
      { projectId: project.projectId, projectPageId: page.projectPageId },
    )
    project.defaultProjectPageId = page.projectPageId
    persist()
  }
  return { load, savePages, publish, unpublish, setDefault }
}
