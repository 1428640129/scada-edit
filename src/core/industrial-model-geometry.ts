import {
  BoxGeometry,
  BufferGeometry,
  CatmullRomCurve3,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Material,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import type { ChillerPart, ModelKind } from './model-catalog'
import { createMatteChillerPlant } from './matte-chiller-plant'
import { realisticModelKinds, type RealisticModelKind } from './realistic-scene-catalog'
import { createRealisticScene } from './realistic-scenes'
import { createSmartPark } from './smart-park'
import { isEnvironmentModel } from './environment-catalog'
import { createEnvironmentScene } from './environment-scenes'

interface Surface {
  color: string
  metalness?: number
  roughness?: number
  opacity?: number
  emissive?: string
  emissiveIntensity?: number
}

export function createModelGeometry(kind: ModelKind, color: string, dark: boolean, part?: ChillerPart): Group {
  if (isEnvironmentModel(kind)) return createEnvironmentScene(kind)
  if (kind === 'smart-park') return createSmartPark()
  if (kind === 'chiller-plant') return createMatteChillerPlant(part)
  if ((realisticModelKinds as readonly string[]).includes(kind)) return createRealisticScene(kind as RealisticModelKind)
  if (kind === 'park') kind = 'campus'
  const root = new Group()
  const materials = new Map<string, MeshStandardMaterial>()
  const palette = {
    accent: color,
    aluminum: dark ? '#8f9ba8' : '#aab4be',
    concrete: dark ? '#505963' : '#c1c7cc',
    darkMetal: dark ? '#252d35' : '#39434d',
    floor: dark ? '#313a43' : '#aeb8c0',
    glass: dark ? '#47768e' : '#6e9eb4',
    panel: dark ? '#66727e' : '#d0d5d9',
    pipeBlue: '#2d83ad',
    pipeOrange: '#b5673f',
    steel: dark ? '#7e8a95' : '#8f9aa4',
  }

  function material(surface: Surface) {
    const key = JSON.stringify(surface)
    if (!materials.has(key)) {
      const opacity = surface.opacity ?? 1
      materials.set(
        key,
        new MeshStandardMaterial({
          color: surface.color,
          emissive: surface.emissive ?? '#000000',
          emissiveIntensity: surface.emissiveIntensity ?? 0,
          metalness: surface.metalness ?? 0.18,
          opacity,
          roughness: surface.roughness ?? 0.5,
          transparent: opacity < 1,
          depthWrite: opacity >= 0.95,
        }),
      )
    }
    return materials.get(key)!
  }

  function add(
    geometry: BufferGeometry,
    surface: Surface,
    position: [number, number, number],
    rotation: [number, number, number] = [0, 0, 0],
  ) {
    const item = new Mesh(geometry, material(surface))
    item.position.set(...position)
    item.rotation.set(...rotation)
    item.castShadow = true
    item.receiveShadow = true
    root.add(item)
    return item
  }

  function box(
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
    surface: Surface,
    radius = 0.04,
  ) {
    const limit = Math.max(0.01, Math.min(width, height, depth) / 2 - 0.001)
    return add(
      radius
        ? new RoundedBoxGeometry(width, height, depth, 3, Math.min(radius, limit))
        : new BoxGeometry(width, height, depth),
      surface,
      [x, y, z],
    )
  }

  function cylinder(
    x: number,
    y: number,
    z: number,
    radius: number,
    height: number,
    surface: Surface,
    rotation: [number, number, number] = [0, 0, 0],
  ) {
    return add(new CylinderGeometry(radius, radius, height, 36), surface, [x, y, z], rotation)
  }

  function pipe(points: Vector3[], radius: number, surface: Surface) {
    return add(
      new TubeGeometry(new CatmullRomCurve3(points, false, 'catmullrom', 0.08), 64, radius, 14),
      surface,
      [0, 0, 0],
    )
  }

  function statusLight(x: number, y: number, z: number, value: string) {
    return add(
      new SphereGeometry(0.065, 16, 12),
      { color: value, emissive: value, emissiveIntensity: 2, metalness: 0.05, roughness: 0.24 },
      [x, y, z],
    )
  }

  function flange(
    x: number,
    y: number,
    z: number,
    radius: number,
    rotation: [number, number, number],
  ) {
    return cylinder(
      x,
      y,
      z,
      radius,
      0.12,
      { color: palette.steel, metalness: 0.72, roughness: 0.28 },
      rotation,
    )
  }

  function rooftopUnit(x: number, y: number, z: number, scale = 1) {
    box(
      x,
      y,
      z,
      1.15 * scale,
      0.58 * scale,
      0.82 * scale,
      { color: palette.aluminum, metalness: 0.62, roughness: 0.34 },
      0.07,
    )
    for (const offset of [-0.32, 0, 0.32])
      box(
        x + offset * scale,
        y,
        z + 0.417 * scale,
        0.05 * scale,
        0.38 * scale,
        0.018,
        { color: palette.darkMetal, metalness: 0.4, roughness: 0.5 },
        0,
      )
  }

  function commercialBuilding(x: number, z: number, width: number, height: number, depth: number) {
    box(
      x,
      height / 2,
      z,
      width,
      height,
      depth,
      { color: palette.concrete, metalness: 0.06, roughness: 0.78 },
      0.08,
    )
    const glassSurface = {
      color: palette.glass,
      metalness: 0.3,
      roughness: 0.18,
      opacity: 0.82,
    }
    box(x, height / 2, z + depth / 2 + 0.018, width - 0.26, height - 0.28, 0.035, glassSurface, 0)
    box(x + width / 2 + 0.018, height / 2, z, 0.035, height - 0.28, depth - 0.26, glassSurface, 0)
    const frame = { color: palette.darkMetal, metalness: 0.62, roughness: 0.32 }
    for (let y = 0.7; y < height; y += 0.72) {
      box(x, y, z + depth / 2 + 0.045, width - 0.24, 0.055, 0.035, frame, 0)
      box(x + width / 2 + 0.045, y, z, 0.035, 0.055, depth - 0.24, frame, 0)
    }
    for (let offset = -width / 2 + 0.55; offset < width / 2; offset += 0.62)
      box(x + offset, height / 2, z + depth / 2 + 0.05, 0.045, height - 0.25, 0.035, frame, 0)
    box(
      x,
      0.7,
      z + depth / 2 + 0.075,
      0.68,
      1.36,
      0.12,
      { color: '#172533', metalness: 0.42, roughness: 0.28 },
      0.02,
    )
    box(
      x,
      1.52,
      z + depth / 2 + 0.68,
      1.8,
      0.12,
      1.28,
      { color: palette.steel, metalness: 0.72, roughness: 0.28 },
      0.03,
    )
    box(
      x,
      height + 0.12,
      z,
      width + 0.12,
      0.24,
      depth + 0.12,
      { color: palette.darkMetal, metalness: 0.42, roughness: 0.4 },
      0.04,
    )
    rooftopUnit(x, height + 0.52, z, Math.min(1, width / 3))
  }

  function urbanBuilding(
    x: number,
    z: number,
    width: number,
    height: number,
    depth: number,
    highlighted = false,
  ) {
    const concrete = highlighted ? palette.panel : palette.concrete
    box(x, height / 2, z, width, height, depth, { color: concrete, metalness: 0.08, roughness: 0.7 }, 0.05)
    const glass = {
      color: highlighted ? palette.accent : palette.glass,
      metalness: 0.38,
      roughness: 0.2,
      opacity: 0.88,
    }
    box(x, height / 2, z + depth / 2 + 0.02, width - 0.18, height - 0.22, 0.04, glass, 0)
    box(x + width / 2 + 0.02, height / 2, z, 0.04, height - 0.22, depth - 0.18, glass, 0)
    const frame = { color: palette.darkMetal, metalness: 0.58, roughness: 0.34 }
    for (let y = 0.55; y < height; y += 0.58) {
      box(x, y, z + depth / 2 + 0.045, width - 0.16, 0.035, 0.025, frame, 0)
      box(x + width / 2 + 0.045, y, z, 0.025, 0.035, depth - 0.16, frame, 0)
    }
    box(x, height + 0.08, z, width * 0.42, 0.16, depth * 0.42, frame, 0.02)
  }

  function bimWall(x: number, z: number, width: number, depth: number, height = 1.45) {
    box(
      x,
      height / 2 + 0.12,
      z,
      width,
      height,
      depth,
      { color: dark ? '#b7c0c9' : '#e3e7ea', metalness: 0.03, roughness: 0.78 },
      0.015,
    )
  }

  function landscapeTree(x: number, z: number, scale = 1) {
    cylinder(x, 0.44 * scale, z, 0.07 * scale, 0.88 * scale, {
      color: '#665746',
      metalness: 0,
      roughness: 1,
    })
    add(
      new SphereGeometry(0.42 * scale, 20, 14),
      { color: dark ? '#315f4b' : '#477d61', metalness: 0, roughness: 0.92 },
      [x, 1.04 * scale, z],
    ).scale.set(0.9, 1.25, 0.9)
  }

  function tank(x: number, z: number, radius: number, height: number) {
    const stainless = { color: palette.steel, metalness: 0.82, roughness: 0.24 }
    cylinder(x, height / 2 + 0.12, z, radius, height, stainless)
    add(new ConeGeometry(radius, radius * 0.45, 36), stainless, [x, height + radius * 0.22 + 0.12, z])
    cylinder(x, 0.11, z, radius + 0.12, 0.2, {
      color: palette.darkMetal,
      metalness: 0.58,
      roughness: 0.38,
    })
    for (const y of [height * 0.28, height * 0.62, height * 0.9])
      add(
        new TorusGeometry(radius + 0.015, 0.035, 10, 36),
        { color: palette.darkMetal, metalness: 0.65, roughness: 0.35 },
        [x, y + 0.12, z],
        [Math.PI / 2, 0, 0],
      )
    cylinder(x + radius + 0.16, height * 0.55, z, 0.055, height * 0.92, {
      color: palette.darkMetal,
      metalness: 0.58,
      roughness: 0.36,
    })
  }

  function stack(x: number, z: number, height: number) {
    cylinder(x, height / 2, z, 0.28, height, {
      color: palette.steel,
      metalness: 0.78,
      roughness: 0.28,
    })
    for (const y of [height * 0.35, height * 0.7, height - 0.35])
      cylinder(x, y, z, 0.31, 0.15, {
        color: palette.accent,
        metalness: 0.46,
        roughness: 0.38,
      })
    cylinder(x, height + 0.08, z, 0.34, 0.16, {
      color: palette.darkMetal,
      metalness: 0.6,
      roughness: 0.32,
    })
  }

  function chiller(x: number, z: number) {
    const shell = { color: palette.aluminum, metalness: 0.72, roughness: 0.28 }
    const vessel = cylinder(x, 0.78, z, 0.48, 3.2, shell, [0, 0, Math.PI / 2])
    vessel.scale.z = 0.88
    for (const side of [-1, 1]) {
      flange(x + side * 1.64, 0.78, z, 0.56, [0, 0, Math.PI / 2])
      cylinder(
        x + side * 1.73,
        0.78,
        z,
        0.34,
        0.16,
        { color: palette.darkMetal, metalness: 0.62, roughness: 0.3 },
        [0, 0, Math.PI / 2],
      )
    }
    box(x, 1.5, z, 2.65, 0.9, 1.18, shell, 0.13)
    box(
      x,
      1.55,
      z + 0.605,
      2.28,
      0.58,
      0.035,
      { color: palette.darkMetal, metalness: 0.48, roughness: 0.36 },
      0,
    )
    for (const offset of [-0.78, -0.38, 0, 0.38, 0.78])
      box(
        x + offset,
        1.55,
        z + 0.63,
        0.035,
        0.48,
        0.02,
        { color: palette.steel, metalness: 0.72, roughness: 0.26 },
        0,
      )
    box(
      x + 1.02,
      1.88,
      z,
      0.52,
      0.42,
      0.78,
      { color: palette.accent, metalness: 0.5, roughness: 0.32 },
      0.08,
    )
    box(
      x + 1.02,
      1.89,
      z + 0.405,
      0.3,
      0.2,
      0.02,
      { color: '#132734', metalness: 0.22, roughness: 0.2 },
      0,
    )
    statusLight(x + 0.94, 2.03, z + 0.422, '#48d597')
    statusLight(x + 1.1, 2.03, z + 0.422, '#e9c74f')
    for (const side of [-1.05, 1.05])
      box(
        x + side,
        0.22,
        z,
        0.38,
        0.34,
        0.9,
        { color: palette.darkMetal, metalness: 0.62, roughness: 0.36 },
        0.03,
      )
  }

  function circulationPump(x: number, z: number, pipeColor: string) {
    const motor = cylinder(
      x - 0.22,
      0.56,
      z,
      0.3,
      0.78,
      { color: palette.darkMetal, metalness: 0.68, roughness: 0.3 },
      [0, 0, Math.PI / 2],
    )
    motor.scale.z = 0.9
    const housing = add(
      new SphereGeometry(0.4, 28, 20),
      { color: pipeColor, metalness: 0.55, roughness: 0.3 },
      [x + 0.3, 0.56, z],
    )
    housing.scale.set(0.72, 1, 1)
    flange(x + 0.02, 0.56, z, 0.38, [0, 0, Math.PI / 2])
    flange(x + 0.62, 0.56, z, 0.36, [0, 0, Math.PI / 2])
    box(
      x,
      0.13,
      z,
      1.35,
      0.18,
      0.82,
      { color: palette.steel, metalness: 0.68, roughness: 0.34 },
      0.04,
    )
    box(
      x - 0.24,
      0.57,
      z + 0.315,
      0.48,
      0.16,
      0.025,
      { color: '#152a38', metalness: 0.26, roughness: 0.22 },
      0.01,
    )
    statusLight(x - 0.33, 0.57, z + 0.335, '#48d597')
  }

  function valveWheel(x: number, y: number, z: number, color: string) {
    add(
      new TorusGeometry(0.18, 0.035, 10, 28),
      { color, metalness: 0.5, roughness: 0.32 },
      [x, y, z],
      [Math.PI / 2, 0, 0],
    )
    cylinder(
      x,
      y - 0.2,
      z,
      0.045,
      0.38,
      { color: palette.steel, metalness: 0.7, roughness: 0.28 },
    )
    add(
      new SphereGeometry(0.13, 18, 14),
      { color: palette.darkMetal, metalness: 0.66, roughness: 0.3 },
      [x, y - 0.42, z],
    )
  }

  function pressureGauge(x: number, y: number, z: number) {
    cylinder(
      x,
      y,
      z,
      0.16,
      0.07,
      { color: '#e6edf2', metalness: 0.22, roughness: 0.26 },
      [Math.PI / 2, 0, 0],
    )
    add(
      new TorusGeometry(0.16, 0.025, 10, 28),
      { color: palette.darkMetal, metalness: 0.7, roughness: 0.24 },
      [x, y, z + 0.04],
    )
    box(
      x,
      y,
      z + 0.082,
      0.02,
      0.11,
      0.018,
      { color: '#1b5168', metalness: 0.28, roughness: 0.24 },
      0,
    )
    cylinder(
      x,
      y - 0.25,
      z,
      0.035,
      0.34,
      { color: palette.steel, metalness: 0.7, roughness: 0.28 },
    )
  }

  const equipmentFloor = kind === 'hvac' || kind === 'bim' || kind === 'twin'
  const floorWidth = kind === 'hvac' ? 12.5 : kind === 'bim' ? 13 : 14
  const floorDepth = kind === 'hvac' ? 7.6 : kind === 'bim' ? 9 : kind === 'twin' ? 9.5 : 11
  box(
    0,
    -0.28,
    0,
    floorWidth,
    0.42,
    floorDepth,
    {
      color: kind === 'twin' ? '#071526' : palette.floor,
      metalness: kind === 'twin' ? 0.42 : 0.12,
      roughness: kind === 'twin' ? 0.38 : 0.82,
    },
    0.12,
  )
  if (!equipmentFloor) {
    box(
      0,
      -0.045,
      3.9,
      12.8,
      0.045,
      1.3,
      { color: dark ? '#46515a' : '#7e8992', metalness: 0.12, roughness: 0.7 },
      0.01,
    )
    for (let x = -5.3; x <= 5.3; x += 1.45)
      box(
        x,
        -0.015,
        3.9,
        0.62,
        0.016,
        0.055,
        { color: '#e8edf0', metalness: 0, roughness: 0.8 },
        0,
      )
  }

  if (kind === 'building') {
    commercialBuilding(-1.65, -0.65, 3.75, 7.15, 3.65)
    commercialBuilding(2.35, 0.15, 2.75, 3.65, 3.15)
    box(
      -1.65,
      7.62,
      -0.65,
      1.35,
      0.56,
      1.18,
      { color: palette.aluminum, metalness: 0.7, roughness: 0.28 },
      0.07,
    )
    for (const x of [-5.3, 5.35]) for (const z of [-2.9, 1.65]) landscapeTree(x, z, 0.86)
  } else if (kind === 'city') {
    const buildings: [number, number, number, number, number][] = [
      [-4.9, -2.5, 1.35, 3.25, 1.45],
      [-2.95, -2.65, 1.45, 5.6, 1.55],
      [-0.9, -2.55, 1.55, 4.15, 1.55],
      [1.25, -2.55, 1.55, 6.75, 1.6],
      [3.55, -2.5, 1.45, 4.8, 1.5],
      [5.25, -2.45, 1.1, 2.8, 1.35],
      [-4.65, 0.05, 1.55, 4.65, 1.6],
      [-2.35, 0.15, 1.45, 3.45, 1.5],
      [0, -0.05, 1.7, 7.7, 1.75],
      [2.5, 0.1, 1.5, 3.65, 1.55],
      [4.75, 0, 1.55, 5.35, 1.6],
      [-3.7, 2.45, 1.65, 3.55, 1.45],
      [-1.25, 2.45, 1.45, 4.8, 1.4],
      [1.15, 2.45, 1.55, 3.05, 1.45],
      [3.75, 2.45, 1.9, 4.15, 1.5],
    ]
    buildings.forEach(([x, z, width, height, depth], index) =>
      urbanBuilding(x, z, width, height, depth, index === 8),
    )
    box(0, 0.015, 1.35, 13, 0.03, 0.62, { color: '#626f7b', metalness: 0.1, roughness: 0.8 }, 0)
    box(-1.15, 0.02, 0, 0.72, 0.035, 9.6, { color: '#66737e', metalness: 0.1, roughness: 0.8 }, 0)
  } else if (kind === 'tower') {
    box(0, 0.62, -0.6, 7.4, 1.25, 4.8, { color: palette.panel, metalness: 0.2, roughness: 0.56 }, 0.08)
    urbanBuilding(-0.7, -0.75, 3.9, 8.6, 3.35, true)
    urbanBuilding(3.45, 0.15, 2.2, 4.4, 2.65)
    box(-0.7, 9.08, -0.75, 2.45, 0.45, 1.9, { color: palette.darkMetal, metalness: 0.62, roughness: 0.28 }, 0.04)
    for (const x of [-5.2, 5.4]) for (const z of [-2.45, 1.65]) landscapeTree(x, z, 0.76)
  } else if (kind === 'bim') {
    box(0, 0.02, 0, 12.25, 0.18, 8.25, { color: dark ? '#77828c' : '#d5dadd', metalness: 0.08, roughness: 0.78 }, 0.03)
    bimWall(0, -4.02, 12.1, 0.18)
    bimWall(0, 4.02, 12.1, 0.18)
    bimWall(-6.02, 0, 0.18, 8.2)
    bimWall(6.02, 0, 0.18, 8.2)
    bimWall(-2.15, -1.9, 0.16, 4.1)
    bimWall(-2.15, 2.7, 0.16, 2.65)
    bimWall(1.2, -2.3, 0.16, 3.45)
    bimWall(3.6, -0.65, 4.8, 0.16)
    bimWall(3.75, 2.05, 4.5, 0.16)
    box(-0.3, 0.92, 1.85, 2.1, 1.62, 2.1, { color: palette.darkMetal, metalness: 0.28, roughness: 0.5 }, 0.02)
    for (const x of [-4.5, 0, 4.5])
      cylinder(x, 0.98, -2.7, 0.1, 1.75, { color: palette.steel, metalness: 0.68, roughness: 0.3 })
    for (const z of [-3.15, -1.25, 0.65, 2.75])
      box(0.95, 0.96, z, 0.035, 1.55, 1.35, { color: palette.glass, metalness: 0.2, roughness: 0.16, opacity: 0.5 }, 0)
  } else if (kind === 'twin') {
    const glow = { color: '#0b79a8', emissive: '#08bff7', emissiveIntensity: 1.2, metalness: 0.52, roughness: 0.2 }
    const darkGlass = { color: '#0b2944', emissive: '#063d67', emissiveIntensity: 0.38, metalness: 0.56, roughness: 0.16 }
    box(0, 0.05, 0, 12.4, 0.18, 7.9, { color: '#071b31', emissive: '#052944', emissiveIntensity: 0.42, metalness: 0.6, roughness: 0.3 }, 0.08)
    box(-0.9, 4.25, -0.65, 4.25, 8.35, 3.55, darkGlass, 0.05)
    box(3.65, 2.25, 0.05, 2.45, 4.35, 2.8, darkGlass, 0.05)
    box(-0.4, 0.56, 2.45, 8.9, 1.05, 2.25, darkGlass, 0.06)
    for (let y = 0.65; y < 8.3; y += 0.62)
      box(-0.9, y, 1.145, 4.05, 0.04, 0.045, glow, 0)
    for (let x = -2.75; x <= 0.95; x += 0.62)
      box(x, 4.2, 1.17, 0.035, 8.1, 0.04, glow, 0)
    for (let y = 0.65; y < 4.25; y += 0.6)
      box(3.65, y, 1.475, 2.3, 0.04, 0.04, glow, 0)
    add(new TorusGeometry(5.75, 0.045, 8, 96), glow, [0, 0.2, 0], [Math.PI / 2, 0, 0])
    for (const x of [-5.25, 5.25]) statusLight(x, 0.32, 2.9, '#28d7ff')
  } else if (kind === 'factory') {
    box(0, 1.35, -1, 8.5, 2.7, 4.8, { color: palette.panel, metalness: 0.36, roughness: 0.48 }, 0.07)
    for (let x = -3.65; x <= 3.65; x += 1.22) {
      box(
        x,
        2.82,
        -1,
        0.72,
        0.16,
        4.25,
        { color: palette.glass, metalness: 0.4, roughness: 0.22 },
        0.02,
      ).rotation.z = -0.12
      box(
        x,
        1.12,
        1.415,
        0.82,
        1.82,
        0.035,
        { color: palette.darkMetal, metalness: 0.5, roughness: 0.38 },
        0,
      )
    }
    box(
      0,
      0.35,
      1.48,
      7.7,
      0.08,
      0.08,
      { color: palette.accent, metalness: 0.5, roughness: 0.35 },
      0,
    )
    tank(-5.15, 2.15, 0.62, 2.15)
    tank(-3.62, 2.15, 0.62, 2.15)
    stack(4.65, -2.55, 4.6)
    stack(5.55, -2.55, 4.15)
    pipe(
      [new Vector3(-5.15, 2.45, 2.15), new Vector3(-5.15, 3.35, 2.15), new Vector3(-1.8, 3.35, 2.15)],
      0.1,
      { color: palette.pipeBlue, metalness: 0.52, roughness: 0.3 },
    )
    box(
      -4.36,
      2.05,
      2.15,
      2.45,
      0.08,
      0.65,
      { color: palette.darkMetal, metalness: 0.56, roughness: 0.38 },
      0.02,
    )
  } else if (kind === 'campus') {
    commercialBuilding(-4, -1.45, 2.5, 4.15, 3.6)
    commercialBuilding(4, -1.45, 2.5, 4.15, 3.6)
    commercialBuilding(0, -3.05, 4.75, 3.2, 1.75)
    box(
      0,
      -0.005,
      0.6,
      4.35,
      0.05,
      3.25,
      { color: dark ? '#315f55' : '#5f8b76', metalness: 0, roughness: 0.92 },
      0.02,
    )
    box(0, 0.02, 0.6, 0.035, 0.025, 3.15, { color: '#e8ece8', metalness: 0, roughness: 0.84 }, 0)
    for (const x of [-2.85, 2.85]) for (const z of [-0.05, 1.5, 2.45]) landscapeTree(x, z, 0.72)
    box(
      0,
      0.78,
      -3.96,
      0.92,
      1.56,
      0.18,
      { color: palette.accent, metalness: 0.42, roughness: 0.34 },
      0.04,
    )
  } else if (kind === 'hvac') {
    for (const x of [-3.75, 0, 3.75]) chiller(x, -0.45)

    for (const x of [-4.5, -1.5, 1.5, 4.5]) circulationPump(x, 1.45, palette.pipeBlue)
    for (const x of [-4.5, -1.5, 1.5, 4.5]) {
      const safetyLine = { color: '#d5a83f', metalness: 0.08, roughness: 0.62 }
      box(x, -0.055, 0.74, 1.8, 0.035, 0.05, safetyLine, 0)
      box(x, -0.055, 2.16, 1.8, 0.035, 0.05, safetyLine, 0)
      box(x - 0.88, -0.055, 1.45, 0.05, 0.035, 1.42, safetyLine, 0)
      box(x + 0.88, -0.055, 1.45, 0.05, 0.035, 1.42, safetyLine, 0)
    }

    for (const [z, value] of [
      [-3.35, palette.pipeBlue],
      [2.45, palette.pipeOrange],
    ] as const) {
      pipe(
        [
          new Vector3(-5.5, 0.68, z),
          new Vector3(-5.5, 2.9, z),
          new Vector3(5.5, 2.9, z),
          new Vector3(5.5, 0.68, z),
        ],
        0.16,
        { color: value, metalness: 0.58, roughness: 0.3 },
      )
      for (const x of [-3.75, 0, 3.75]) {
        flange(x, 2.9, z, 0.23, [Math.PI / 2, 0, 0])
        cylinder(
          x,
          2.9,
          z,
          0.19,
          0.2,
          { color: value, metalness: 0.54, roughness: 0.3 },
          [Math.PI / 2, 0, 0],
        )
      }
    }

    for (const x of [-3.75, 0, 3.75]) {
      pipe(
        [
          new Vector3(x, 2.9, -3.35),
          new Vector3(x, 2.05, -3.35),
          new Vector3(x, 2.05, -1.18),
          new Vector3(x, 1.58, -1.18),
        ],
        0.1,
        { color: palette.pipeBlue, metalness: 0.58, roughness: 0.28 },
      )
      pipe(
        [
          new Vector3(x, 2.9, 2.45),
          new Vector3(x, 2.08, 2.45),
          new Vector3(x, 2.08, 0.4),
          new Vector3(x, 1.7, 0.4),
        ],
        0.1,
        { color: palette.pipeOrange, metalness: 0.58, roughness: 0.28 },
      )
      valveWheel(x, 2.34, -3.35, '#42b9df')
      valveWheel(x, 2.34, 2.45, '#d98245')
    }

    for (const x of [-4.5, -1.5, 1.5, 4.5]) {
      pipe(
        [
          new Vector3(x + 0.62, 0.56, 1.45),
          new Vector3(x + 0.9, 0.56, 1.45),
          new Vector3(x + 0.9, 1.12, 1.45),
          new Vector3(x + 0.9, 1.12, 2.45),
        ],
        0.085,
        { color: palette.pipeBlue, metalness: 0.58, roughness: 0.28 },
      )
    }

    pressureGauge(-4.7, 3.22, -3.32)
    pressureGauge(4.65, 3.22, 2.42)

    for (const x of [-5.5, 5.5]) {
      box(
        x,
        1.42,
        -3.35,
        0.12,
        2.7,
        0.16,
        { color: palette.steel, metalness: 0.72, roughness: 0.3 },
        0.01,
      )
      box(
        x,
        0.12,
        -3.35,
        0.62,
        0.12,
        0.62,
        { color: palette.darkMetal, metalness: 0.62, roughness: 0.36 },
        0.02,
      )
    }

    box(5.45, 1.05, 0.35, 1.05, 2.1, 0.92, { color: palette.panel, metalness: 0.45, roughness: 0.4 }, 0.08)
    box(
      5.45,
      1.45,
      0.82,
      0.64,
      0.52,
      0.025,
      { color: '#142c3b', metalness: 0.25, roughness: 0.2 },
      0.01,
    )
    statusLight(5.25, 1.79, 0.84, '#48d597')
    statusLight(5.46, 1.79, 0.84, '#e9c74f')
    statusLight(5.67, 1.79, 0.84, '#e76c5f')
    box(-5.45, 0.92, 0.3, 0.88, 1.84, 0.78, { color: palette.panel, metalness: 0.45, roughness: 0.4 }, 0.07)
    for (const y of [0.52, 0.82, 1.12, 1.42])
      box(
        -5.45,
        y,
        0.7,
        0.58,
        0.08,
        0.025,
        { color: y === 1.42 ? '#2dd4bf' : '#233b49', metalness: 0.22, roughness: 0.3 },
        0.01,
      )
  }
  return root
}

export function disposeModelGeometry(root: Group) {
  const geometries = new Set<BufferGeometry>()
  const materials = new Set<Material>()
  root.traverse((object) => {
    const drawable = object as Mesh
    if ('isInstancedMesh' in drawable && drawable.isInstancedMesh) (drawable as import('three').InstancedMesh).dispose()
    // Loaded source geometry belongs to the asset cache; cloned materials and overlays belong to this instance.
    if (drawable.geometry && !drawable.userData.sharedGeometry) geometries.add(drawable.geometry)
    if (drawable.material) {
      const list = Array.isArray(drawable.material) ? drawable.material : [drawable.material]
      list.forEach((item) => materials.add(item))
    }
  })
  geometries.forEach((geometry) => geometry.dispose())
  materials.forEach((item) => item.dispose())
  root.userData.ownedTextures?.forEach((texture: { dispose: () => void }) => texture.dispose())
}
