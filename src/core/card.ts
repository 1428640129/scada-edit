export interface CardSettings {
  borderRadius: number
  borderWidth: number
  borderStyle: 'solid' | 'dashed' | 'dotted'
  borderColor: string
  backgroundColor: string
  shadow: 'none' | 'soft' | 'medium'
  headerDivider: boolean
}

export function createCardSettings(): CardSettings {
  return { borderRadius: 16, borderWidth: 1, borderStyle: 'solid', borderColor: '', backgroundColor: '', shadow: 'soft', headerDivider: true }
}

export function parseCardSettings(input: unknown): CardSettings {
  const result = createCardSettings()
  if (input === undefined) return result
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('卡片外观配置必须是对象')
  const source = input as Record<string, unknown>
  for (const [key, max] of [['borderRadius', 256], ['borderWidth', 20]] as const) {
    if (source[key] === undefined) continue
    if (typeof source[key] !== 'number' || !Number.isFinite(source[key])) throw new Error('卡片圆角和边框宽度必须是有限数字')
    result[key] = Math.min(max, Math.max(0, source[key]))
  }
  for (const key of ['borderColor', 'backgroundColor'] as const) {
    const value = source[key]
    if (value === undefined) continue
    if (typeof value !== 'string' || !/^(?:|transparent|#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8}))$/i.test(value)) throw new Error('卡片颜色必须是十六进制颜色或透明色')
    result[key] = value
  }
  if (['solid', 'dashed', 'dotted'].includes(String(source.borderStyle))) result.borderStyle = source.borderStyle as CardSettings['borderStyle']
  if (['none', 'soft', 'medium'].includes(String(source.shadow))) result.shadow = source.shadow as CardSettings['shadow']
  if (typeof source.headerDivider === 'boolean') result.headerDivider = source.headerDivider
  return result
}

export function cardSurfaceStyle(input: CardSettings | undefined, dark: boolean) {
  const card = parseCardSettings(input)
  const line = dark ? '#344154' : '#dce5ef'
  return {
    borderRadius: card.borderRadius + 'px',
    border: `${card.borderWidth}px ${card.borderStyle} ${card.borderColor || line}`,
    background: card.backgroundColor || (dark ? '#1e2735' : '#ffffff'),
    boxShadow: card.shadow === 'none' ? 'none' : card.shadow === 'medium'
      ? `0 12px 32px ${dark ? '#00000040' : '#344a6624'}`
      : `0 5px 18px ${dark ? '#00000029' : '#344a6612'}`,
    '--card-divider-color': card.headerDivider ? line : 'transparent',
  }
}
