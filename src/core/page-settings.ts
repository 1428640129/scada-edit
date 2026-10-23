import type { Meta2dData } from '@meta2d/core'

export interface PageSettings {
  width: number
  height: number
  theme: 'light' | 'dark'
  followAppearance: boolean
  ruler: boolean
  gridSize: number
  snapToGrid: boolean
  previewFit: 'contain' | 'width' | 'height' | 'original'
  publishedFit: 'contain' | 'follow'
  previewPan: boolean
  showPublishedMenu?: boolean
  previewZoom: boolean
}

const record = (value: unknown): Record<string, unknown> =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
const positive = (value: unknown, fallback: number, min: number, max: number) =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.round(Math.min(max, Math.max(min, value)))
    : fallback

// 旧项目没有 settings 时，从引擎数据补齐，保持版本 1 的文件可继续使用。
export function normalizeSettings(value?: unknown, data?: Partial<Meta2dData>): PageSettings {
  const settings = record(value)
  return {
    width: positive(settings.width ?? data?.width, 1920, 320, 7680),
    height: positive(settings.height ?? data?.height, 1080, 240, 4320),
    theme: settings.theme === 'dark' ? 'dark' : 'light',
    // 兼容旧版默认空白页；明确设置过的固定背景不再自动切换。
    followAppearance:
      typeof settings.followAppearance === 'boolean'
        ? settings.followAppearance
        : data?.pens?.length === 0 &&
          !data.bkImage &&
          ['#ffffff', '#1e2430', '#1e2635'].includes(
            typeof data.background === 'string' ? data.background.toLowerCase() : '',
          ),
    ruler: typeof settings.ruler === 'boolean' ? settings.ruler : true,
    gridSize: positive(settings.gridSize ?? data?.gridSize, 20, 5, 100),
    snapToGrid: settings.snapToGrid !== false,
    previewFit: ['contain', 'width', 'height', 'original'].includes(String(settings.previewFit))
      ? (settings.previewFit as PageSettings['previewFit'])
      : 'contain',
    // Retire legacy per-component stretching: stitched assets need one shared scale.
    publishedFit: settings.publishedFit === 'follow' ? 'follow' : 'contain',
    previewPan: settings.previewPan === true,
    previewZoom: settings.previewZoom === true,
    showPublishedMenu: settings.showPublishedMenu !== false,
  }
}

export const canvasThemes = {
  light: {
    background: '#ffffff',
    gridColor: '#edf0f5',
    ruleColor: '#91a0b7',
    workspace: '#e9edf4',
  },
  dark: { background: '#1e2430', gridColor: '#262e3b', ruleColor: '#718198', workspace: '#070a0f' },
}
