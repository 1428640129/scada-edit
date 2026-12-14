import type { Meta2dData, Pen } from '@meta2d/core'
import type { PageSettings } from './page-settings'
import type { ImageAsset } from './assets'
import type { MaterialReference } from './materials'
import type { WidgetConfig } from './widgets'
import type { AnimationConfig, EventRule } from './behaviors'
import type { SceneBackgroundId } from './scene-background-catalog'

export type PointValue = number | boolean | string | null
export interface PointBinding {
  pointId: string
  mode: 'value' | 'status'
  suffix: string
  source?: 'demo' | 'mqtt'
  name?: string
  gatewayId?: string
  pointNum?: string
  deviceId?: string
  deviceName?: string
  access?: 'readonly' | 'readwrite'
  readSign?: string
  readFactor?: number
  decimals?: number
  writeSign?: string
  writeFactor?: number
  action?: 'set0' | 'set1' | 'toggle' | 'custom'
  controlValue?: string | number
  mappings?: {
    operator: '=' | '!=' | '>' | '>=' | '<' | '<='
    value: string
    text: string
    color: string
  }[]
}
export type StudioPen = Pen & {
  label?: string
  binding?: PointBinding
  widget?: WidgetConfig
  studioResource?: MaterialReference
  studioAnimation?: AnimationConfig
  studioEvents?: EventRule[]
  studioBackground?: SceneBackgroundId
  studioLight?: 'windows' | 'landscape'
}
export interface StudioPage {
  projectPageId?: string
  localDraft?: boolean
  remote?: {
    parentId?: string
    orderNum?: number
    remark?: string
    deployStatus?: string
    publishedAt?: string
    unavailable?: string
    creationPending?: boolean
  }
  id: string
  name: string
  data: Meta2dData
  settings?: PageSettings
}
export interface StudioProject {
  projectId?: string
  defaultProjectPageId?: string
  schema: 'xutu-studio'
  version: 1
  id: string
  name: string
  activePageId: string
  pages: StudioPage[]
  assets?: ImageAsset[]
  savedAt?: string
}
export interface DataPoint {
  id: string
  name: string
  value: PointValue
  unit: string
  gatewayId?: string
  pointNum?: string
  deviceId?: string
  deviceName?: string
  description?: string
  updatedAt?: number
}
export interface DataSourceAdapter {
  subscribe(listener: (points: DataPoint[]) => void): () => void
}
export const uid = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('')
