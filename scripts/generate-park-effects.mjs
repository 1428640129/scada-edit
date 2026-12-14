import { chromium } from '@playwright/test'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import path from 'node:path'
import { deflateSync } from 'node:zlib'

// A 16-step alpha palette preserves soft light while avoiding large embedded
// RGBA images in saved projects. Palette RGB is constant; only emission varies.
function emissionPng(alpha, rgb) {
  const crc32 = data => {
    let crc = 0xffffffff
    for (const byte of data) {
      crc ^= byte
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
    }
    return (crc ^ 0xffffffff) >>> 0
  }
  const chunk = (name, bytes) => {
    const content = Buffer.concat([Buffer.from(name), bytes]), result = Buffer.alloc(bytes.length + 12)
    result.writeUInt32BE(bytes.length); content.copy(result, 4); result.writeUInt32BE(crc32(content), result.length - 4)
    return result
  }
  const header = Buffer.alloc(13); header.writeUInt32BE(1920); header.writeUInt32BE(1080, 4); header[8] = 4; header[9] = 3
  const palette = Buffer.from(Array.from({ length: 16 }, () => rgb).flat())
  const transparency = Buffer.from(Array.from({ length: 16 }, (_, i) => Math.round(i * 255 / 15)))
  const raw = Buffer.alloc(961 * 1080), pixels = Buffer.from(alpha, 'base64')
  for (let y = 0; y < 1080; y++) for (let x = 0; x < 1920; x += 2)
    raw[y * 961 + 1 + x / 2] = (pixels[y * 1920 + x] << 4) | pixels[y * 1920 + x + 1]
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), chunk('IHDR', header), chunk('PLTE', palette), chunk('tRNS', transparency), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))])
}

// Emission-only overlays calibrated to the bundled 1920×1080 plate. The
// photograph is never rewritten; frames, foliage and roof surfaces stay intact.
const directory = path.resolve('output/software-park-effects-v1')
await mkdir(directory, { recursive: true })
const source = 'data:image/jpeg;base64,' + (await readFile('public/scene-backgrounds/v3/software_park.jpg')).toString('base64')
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage()
  const assets = await page.evaluate(async source => {
    const image = new Image(); image.src = source; await image.decode()
    const make = () => { const c = document.createElement('canvas'); c.width = 1920; c.height = 1080; return c }
    const original = make(), oc = original.getContext('2d', { willReadFrequently: true })
    oc.drawImage(image, 0, 0)
    const pixels = oc.getImageData(0, 0, 1920, 1080).data
    const windows = make(), wc = windows.getContext('2d'), mask = make(), mc = mask.getContext('2d')
    const facades = [
      [[315,423],[527,372],[527,515],[315,570]],
      [[192,418],[242,433],[242,541],[192,527]],
      [[608,291],[704,272],[704,408],[608,429]],
      [[728,264],[783,253],[783,379],[728,391]],
      [[810,260],[887,247],[887,348],[810,365]],
      [[600,414],[886,353],[886,396],[600,452]],
      [[532,272],[574,286],[574,401],[532,385]],
      [[921,357],[1106,406],[1106,513],[921,466]],
      [[1125,405],[1180,391],[1180,468],[1125,484]],
      [[930,486],[1180,502],[1180,546],[930,529]],
      [[887,641],[1043,684],[1043,777],[887,734]],
      [[1088,670],[1223,629],[1223,744],[1088,787]],
      [[892,761],[1040,802],[1040,829],[892,789]],
      [[160,709],[204,717],[267,718],[341,702],[421,685],[493,662],[493,718],[421,746],[340,772],[260,787],[201,786],[160,764]],
    ]
    mc.fillStyle = '#fff'
    for (const polygon of facades) {
      mc.beginPath(); polygon.forEach(([x,y], i) => i ? mc.lineTo(x,y) : mc.moveTo(x,y)); mc.closePath(); mc.fill()
    }
    const area = mc.getImageData(0, 0, 1920, 1080).data
    const output = wc.createImageData(1920, 1080)
    const smooth = (low, high, value) => { const t = Math.max(0,Math.min(1,(value-low)/(high-low))); return t*t*(3-2*t) }
    for (let i = 0; i < pixels.length; i += 4) {
      if (!area[i+3]) continue
      const r = pixels[i], g = pixels[i+1], b = pixels[i+2], luma = (r+g+b)/3
      // Continuous weights avoid noisy threshold-shaped patches in reflections.
      const glass = smooth(65,110,luma) * (1-smooth(150,211,luma))
      const foliage = 1-smooth(2,13,g-Math.max(r,b))
      const trim = 1-smooth(25,48,b-r)
      const strength = glass * foliage * trim
      output.data[i] = 255; output.data[i+1] = 212; output.data[i+2] = 145
      output.data[i+3] = Math.round(strength * .48 * 255)
    }
    wc.putImageData(output, 0, 0)
    const softened = make(), sc = softened.getContext('2d')
    sc.filter = 'blur(.65px)'; sc.drawImage(windows,0,0); sc.filter = 'none'
    sc.globalCompositeOperation = 'destination-in'; sc.drawImage(mask,0,0)
    // A restrained cool tint removes the plate's baked-in warm window glow
    // while the switch is off. It also preserves visible glazing reflections.
    const shade = make(), shadeContext = shade.getContext('2d')
    shadeContext.globalAlpha = .38 / .48; shadeContext.drawImage(softened,0,0)
    const landscape = make(), lc = landscape.getContext('2d')
    const lights = [[433,566],[742,429],[971,548],[932,817],[273,794],[615,882],[797,880],[1159,865],[1164,508],[556,603],[865,616],[607,779],[831,782],[359,793],[670,571],[490,773]]
    for (const [x,y] of lights) {
      lc.save(); lc.translate(x,y); lc.scale(1,.38)
      const glow = lc.createRadialGradient(0,0,0,0,0,21)
      glow.addColorStop(0, 'rgba(255,219,158,.85)'); glow.addColorStop(.22,'rgba(255,201,120,.42)'); glow.addColorStop(1,'rgba(255,188,100,0)')
      lc.fillStyle = glow; lc.beginPath(); lc.arc(0,0,21,0,Math.PI*2); lc.fill(); lc.restore()
      lc.fillStyle = '#fff3d3'; lc.beginPath(); lc.ellipse(x,y-.5,1.4,.8,0,0,Math.PI*2); lc.fill()
    }
    const alpha = ctx => {
      const pixels = ctx.getImageData(0,0,1920,1080).data, bytes = new Uint8Array(1920*1080)
      for (let i = 0; i < bytes.length; i++) bytes[i] = Math.round(pixels[i*4+3] / 255 * 15)
      let binary = ''
      for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i,i+8192))
      return btoa(binary)
    }
    return { windows: alpha(sc), windowsOff: alpha(shadeContext), landscape: alpha(lc), facades, lights }
  }, source)
  const images = {}
  for (const kind of ['windows', 'windowsOff', 'landscape']) {
    const png = emissionPng(assets[kind], kind === 'windows' ? [255,212,145] : kind === 'windowsOff' ? [28,46,61] : [255,220,160])
    await writeFile(path.join(directory, `${kind}.png`), png)
    images[kind] = 'data:image/png;base64,' + png.toString('base64')
  }
  await writeFile(path.join(directory, 'calibration.json'), JSON.stringify({ width: 1920, height: 1080, facades: assets.facades, lights: assets.lights }, null, 2))
  await writeFile('src/assets/park-effects.json', JSON.stringify(images))
  console.log('Software park emission maps generated:', Object.fromEntries(Object.entries(images).map(([key,value]) => [key, value.length])))
} finally { await browser.close() }
