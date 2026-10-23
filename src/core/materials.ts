import { backendId } from './project-context'
import { isRecord } from './point-protocol'
import { isRasterDataUrl, type ImageAsset } from './assets'

export interface MaterialReference {
  resourceId: string
  ossId?: string
}
export interface Material {
  id: string
  name: string
  folder: boolean
  ossId: string
  url: string
  thumbnail: string
}
export type MaterialImage = ImageAsset & { resource: MaterialReference }

// Remote SVG/GIF assets are displayed as images, never inserted as HTML.
export function imageSource(value: unknown): string {
  if (isRasterDataUrl(value)) return value
  if (typeof value !== 'string' || !value.trim()) return ''
  const source = value.trim()
  if (!/^https?:\/\//i.test(source) && !/^\/(?!\/)/.test(source)) return ''
  try {
    const url = source.startsWith('/') ? new URL(source, location.origin) : new URL(source)
    return /^https?:$/.test(url.protocol) && !url.username && !url.password ? url.href : ''
  } catch {
    return ''
  }
}
export function parseMaterialReference(value: unknown): MaterialReference {
  if (!isRecord(value)) throw new Error('素材信息格式不正确')
  return {
    resourceId: backendId(value.resourceId),
    ossId: backendId(value.ossId, true) || undefined,
  }
}
export function materialRow(row: Record<string, unknown>): Material {
  return {
    id: backendId(row.resourceId),
    name: String(row.resourceName || '未命名素材'),
    folder: String(row.catalogType) !== '2',
    ossId: backendId(row.ossId, true),
    url: imageSource(row.ossIdUrl),
    thumbnail: imageSource(row.thumbnailBase64) || imageSource(row.ossIdUrl),
  }
}
export async function loadMaterialImage(item: Material, url: string): Promise<MaterialImage> {
  const source = imageSource(url)
  if (!source) throw new Error('素材缺少图片地址，请在素材管理中检查')
  const size = await new Promise<{ width: number; height: number }>((resolve, reject) => {
    const image = new Image()
    const timer = setTimeout(() => finish(new Error('素材图片加载超时，请重试')), 15000)
    function finish(error?: Error) {
      clearTimeout(timer)
      image.onload = image.onerror = null
      if (error) reject(error)
      else resolve({ width: image.naturalWidth || 200, height: image.naturalHeight || 200 })
    }
    image.onload = () => finish()
    image.onerror = () => finish(new Error('素材图片无法加载，请检查图片地址或重试'))
    image.src = source
  })
  return {
    id: item.id,
    name: item.name,
    dataUrl: source,
    ...size,
    resource: { resourceId: item.id, ossId: item.ossId || undefined },
  }
}
