import { uid } from './types'

export interface ImageAsset {
  id: string
  name: string
  dataUrl: string
  width: number
  height: number
}
export function isRasterDataUrl(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(value)
  )
}
export async function readImageAsset(file: File, allowGif = false): Promise<ImageAsset> {
  if (!['image/png', 'image/jpeg', 'image/webp', ...(allowGif ? ['image/gif'] : [])].includes(file.type))
    throw new Error(allowGif ? '请选择 PNG、JPG、WebP 或 GIF 图片' : '请选择 PNG、JPG 或 WebP 图片')
  if (file.size > 2 * 1024 * 1024) throw new Error('单张图片不能超过 2 MB')
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('图片读取失败'))
    reader.readAsDataURL(file)
  })
  const image = new Image()
  image.src = dataUrl
  try {
    await image.decode()
  } catch {
    throw new Error('图片无法解码，请换一张图片')
  }
  if (image.naturalWidth > 8192 || image.naturalHeight > 8192)
    throw new Error('图片边长不能超过 8192 像素')
  return {
    id: uid(),
    name: file.name,
    dataUrl,
    width: image.naturalWidth,
    height: image.naturalHeight,
  }
}
