/** Recognize only the exact bundled plate used by the old animated-chiller preset. */
export function migrateLegacyChillerBackground(pen: Record<string, unknown>) {
  if (pen.studioBackground !== undefined || pen.label !== '冷站底图' || pen.width !== 1920 || pen.height !== 1080) return
  const image = pen.image
  if (typeof image !== 'string' || image.length !== 374075) return
  let checksum = 2166136261
  for (let i = 0; i < image.length; i++) checksum = Math.imul(checksum ^ image.charCodeAt(i), 16777619)
  if ((checksum >>> 0) === 2727141264) pen.studioBackground = 'chiller_plant'
}

/** Recognize the supplied park plate even when it was imported as one image. */
export function migrateLegacySoftwareParkBackground(pen: Record<string, unknown>) {
  if (pen.studioBackground !== undefined || typeof pen.image !== 'string') return
  if (/(?:^|\/)scene-backgrounds\/v\d+\/software_park\.jpg(?:[?#].*)?$/i.test(pen.image)) {
    pen.studioBackground = 'software_park'
    return
  }
  if (pen.image.length !== 540787) return
  let checksum = 2166136261
  for (let i = 0; i < pen.image.length; i++) checksum = Math.imul(checksum ^ pen.image.charCodeAt(i), 16777619)
  if ((checksum >>> 0) === 155277543) pen.studioBackground = 'software_park'
}
