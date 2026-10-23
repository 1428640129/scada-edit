import {
  Box3,
  BoxGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Vector3,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { ModelKind } from './model-catalog'

const loader = new GLTFLoader()
const sourceCache = new Map<string, Promise<Group>>()

const URBAN_ASSET = '/models/urban-apartments/urban-apartments.gltf'
const FACTORY_ASSET = '/models/factory-facade/factory-facade.gltf'
const BIM_ARCHITECTURE_ASSET = '/models/bim-sample/architecture.glb'
const BIM_STRUCTURE_ASSET = '/models/bim-sample/structural.glb'

interface BuildingOptions {
  widthModules: number
  depthModules: number
  floors: number
  digital?: boolean
}

function loadSource(url: string) {
  let promise = sourceCache.get(url)
  if (!promise) {
    promise = loader.loadAsync(url).then((gltf) => gltf.scene)
    sourceCache.set(url, promise)
  }
  return promise
}

function prepareObject(object: Object3D, digital = false) {
  object.traverse((child) => {
    const mesh = child as Mesh
    if (!mesh.isMesh) return
    mesh.castShadow = true
    mesh.receiveShadow = true
    const source = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    const materials = source.map((entry) => {
      const material = entry.clone() as MeshStandardMaterial
      const name = material.name.toLowerCase()
      const isGlass = name.includes('glass')
      const isFrame = name.includes('trim') || name.includes('windows')
      const isFacade = name.includes('plaster') || name.includes('brick')
      material.map = null
      material.color.set(
        isGlass
          ? digital ? '#7de7ff' : '#4ec5ef'
          : isFrame
            ? digital ? '#36d9ff' : '#3a91bb'
            : isFacade
              ? digital ? '#123a55' : '#24465c'
              : digital ? '#1d5775' : '#31566c',
      )
      material.emissive.set(
        isGlass ? '#008fc7' : isFrame ? '#004b70' : digital ? '#002f49' : '#001824',
      )
      material.emissiveIntensity = isGlass ? (digital ? 1.35 : 0.82) : isFrame ? 0.42 : 0.16
      material.metalness = isGlass ? 0.62 : isFrame ? 0.72 : 0.46
      material.roughness = isGlass ? 0.14 : isFrame ? 0.24 : 0.42
      if (isGlass) {
        material.transparent = true
        material.opacity = digital ? 0.78 : 0.68
        material.depthWrite = false
      }
      return material
    })
    mesh.material = Array.isArray(mesh.material) ? materials : materials[0]!
  })
}

function moduleFrom(source: Group, name: string, width: number, digital = false) {
  const wrapper = new Group()
  const names = [name]
  if (name.startsWith('wall_')) {
    const insertName = name.slice('wall_'.length)
    if (source.getObjectByName(insertName)) names.push(insertName)
  }
  for (const moduleName of names) {
    const template = source.getObjectByName(moduleName)
    if (!template) throw new Error(`建筑资源缺少构件：${moduleName}`)
    const module = template.clone(true)
    module.position.set(width / 2, 0, 0)
    module.rotation.set(0, 0, 0)
    module.scale.set(1, 1, 1)
    prepareObject(module, digital)
    wrapper.add(module)
  }
  return wrapper
}

function addPanel(
  target: Group,
  source: Group,
  name: string,
  moduleWidth: number,
  position: [number, number, number],
  rotationY: number,
  digital = false,
) {
  const panel = moduleFrom(source, name, moduleWidth, digital)
  panel.position.set(...position)
  panel.rotation.y = rotationY
  target.add(panel)
}

function box(
  target: Group,
  size: [number, number, number],
  position: [number, number, number],
  surface: { color: string; metalness?: number; roughness?: number; emissive?: string },
) {
  const material = new MeshStandardMaterial({
    color: surface.color,
    emissive: surface.emissive ?? '#000000',
    emissiveIntensity: surface.emissive ? 0.7 : 0,
    metalness: surface.metalness ?? 0.08,
    roughness: surface.roughness ?? 0.72,
  })
  const mesh = new Mesh(new BoxGeometry(...size), material)
  mesh.position.set(...position)
  mesh.castShadow = true
  mesh.receiveShadow = true
  target.add(mesh)
  return mesh
}

function buildUrbanBuilding(source: Group, options: BuildingOptions) {
  const building = new Group()
  const moduleWidth = 3
  const floorHeight = 3
  const width = options.widthModules * moduleWidth
  const depth = options.depthModules * moduleWidth
  const windowModules = [
    'wall_window_centered_large_01',
    'wall_window_centered_double_01',
    'wall_window_centered_small_01',
  ]

  for (let floor = 0; floor < options.floors; floor++) {
    const y = floor * floorHeight
    for (let index = 0; index < options.widthModules; index++) {
      const x = -width / 2 + moduleWidth * (index + 0.5)
      const windowName = windowModules[(floor + index) % windowModules.length]!
      const frontName = floor === 0 && index === Math.floor(options.widthModules / 2)
        ? 'wall_door_centered_large_01'
        : windowName
      addPanel(building, source, frontName, moduleWidth, [x, y, depth / 2], 0, options.digital)
      addPanel(building, source, windowName, moduleWidth, [x, y, -depth / 2], Math.PI, options.digital)
    }
    for (let index = 0; index < options.depthModules; index++) {
      const z = -depth / 2 + moduleWidth * (index + 0.5)
      const windowName = windowModules[(floor + index + 1) % windowModules.length]!
      addPanel(building, source, windowName, moduleWidth, [width / 2, y, z], Math.PI / 2, options.digital)
      addPanel(building, source, windowName, moduleWidth, [-width / 2, y, z], -Math.PI / 2, options.digital)
    }
  }

  const roofColor = options.digital ? '#08263a' : '#59616a'
  box(
    building,
    [width + 0.18, 0.28, depth + 0.18],
    [0, options.floors * floorHeight + 0.14, 0],
    {
      color: roofColor,
      emissive: options.digital ? '#00597d' : undefined,
      metalness: options.digital ? 0.5 : 0.18,
      roughness: options.digital ? 0.32 : 0.64,
    },
  )
  box(building, [width + 0.25, 0.3, depth + 0.25], [0, -0.15, 0], {
    color: options.digital ? '#071927' : '#777e84',
    metalness: options.digital ? 0.42 : 0.12,
    roughness: 0.68,
  })
  return building
}

function addUrbanBuilding(
  target: Group,
  source: Group,
  options: BuildingOptions,
  position: [number, number, number],
  scale = 1,
) {
  const building = buildUrbanBuilding(source, options)
  building.position.set(...position)
  building.scale.setScalar(scale)
  target.add(building)
  return building
}

function ground(target: Group, width: number, depth: number, dark: boolean, digital = false) {
  box(target, [width, 0.36, depth], [0, -0.28, 0], {
    color: digital ? '#041827' : dark ? '#0d2332' : '#17384a',
    metalness: digital ? 0.58 : 0.42,
    roughness: digital ? 0.3 : 0.48,
    emissive: digital ? '#043853' : '#061b28',
  })
  const frame = {
    color: digital ? '#48dcff' : '#2698c4',
    emissive: digital ? '#16cfff' : '#087aa5',
    metalness: 0.62,
    roughness: 0.22,
  }
  box(target, [width, 0.055, 0.075], [0, -0.07, depth / 2], frame)
  box(target, [width, 0.055, 0.075], [0, -0.07, -depth / 2], frame)
  box(target, [0.075, 0.055, depth], [width / 2, -0.07, 0], frame)
  box(target, [0.075, 0.055, depth], [-width / 2, -0.07, 0], frame)
}

async function createUrbanModel(kind: ModelKind, dark: boolean) {
  const source = await loadSource(URBAN_ASSET)
  const root = new Group()
  if (kind === 'building') {
    ground(root, 18, 13, dark)
    addUrbanBuilding(root, source, { widthModules: 4, depthModules: 2, floors: 5 }, [0, 0, 0])
  } else if (kind === 'tower') {
    ground(root, 22, 16, dark)
    addUrbanBuilding(root, source, { widthModules: 5, depthModules: 3, floors: 1 }, [0, 0, 0])
    addUrbanBuilding(root, source, { widthModules: 3, depthModules: 2, floors: 9 }, [-1.5, 3, -0.8])
  } else if (kind === 'city') {
    ground(root, 32, 24, dark)
    addUrbanBuilding(root, source, { widthModules: 3, depthModules: 2, floors: 5 }, [-8, 0, -5], 0.72)
    addUrbanBuilding(root, source, { widthModules: 3, depthModules: 2, floors: 8 }, [0, 0, -4], 0.78)
    addUrbanBuilding(root, source, { widthModules: 4, depthModules: 2, floors: 4 }, [8, 0, -4], 0.68)
    addUrbanBuilding(root, source, { widthModules: 3, depthModules: 2, floors: 6 }, [-5, 0, 5.5], 0.7)
    addUrbanBuilding(root, source, { widthModules: 3, depthModules: 2, floors: 4 }, [5, 0, 5.7], 0.72)
    box(root, [1.5, 0.08, 22], [0, -0.04, 0], {
      color: '#08283a',
      emissive: '#04415e',
      metalness: 0.5,
      roughness: 0.34,
    })
    box(root, [30, 0.08, 1.5], [0, -0.03, 1.1], {
      color: '#08283a',
      emissive: '#04415e',
      metalness: 0.5,
      roughness: 0.34,
    })
  } else if (kind === 'campus') {
    ground(root, 30, 20, dark)
    addUrbanBuilding(root, source, { widthModules: 4, depthModules: 2, floors: 3 }, [-7.2, 0, -2.5], 0.76)
    addUrbanBuilding(root, source, { widthModules: 4, depthModules: 2, floors: 3 }, [7.2, 0, -2.5], 0.76)
    addUrbanBuilding(root, source, { widthModules: 5, depthModules: 2, floors: 2 }, [0, 0, 6], 0.7)
  } else if (kind === 'twin') {
    ground(root, 22, 16, true, true)
    addUrbanBuilding(root, source, { widthModules: 4, depthModules: 3, floors: 1, digital: true }, [0, 0, 0])
    addUrbanBuilding(root, source, { widthModules: 3, depthModules: 2, floors: 8, digital: true }, [-1.5, 3, -0.8])
  }
  root.userData.cachedAsset = true
  return root
}

function buildFactory(source: Group, dark: boolean) {
  const root = new Group()
  const moduleWidth = 4
  const widthModules = 4
  const depthModules = 2
  const width = moduleWidth * widthModules
  const depth = moduleWidth * depthModules
  ground(root, 23, 15, dark)
  for (let floor = 0; floor < 2; floor++) {
    const y = floor * 4
    for (let index = 0; index < widthModules; index++) {
      const x = -width / 2 + moduleWidth * (index + 0.5)
      const front = floor === 0 && index < 2
        ? 'wall_door_garage_double_01'
        : 'wall_window_centered_large_01'
      addPanel(root, source, front, moduleWidth, [x, y, depth / 2], 0)
      addPanel(root, source, 'wall_window_centered_medium_01', moduleWidth, [x, y, -depth / 2], Math.PI)
    }
    for (let index = 0; index < depthModules; index++) {
      const z = -depth / 2 + moduleWidth * (index + 0.5)
      addPanel(root, source, 'wall_window_tall_small_01', moduleWidth, [width / 2, y, z], Math.PI / 2)
      addPanel(root, source, 'wall_window_tall_small_01', moduleWidth, [-width / 2, y, z], -Math.PI / 2)
    }
  }
  box(root, [width + 0.25, 0.34, depth + 0.25], [0, 8.17, 0], {
    color: '#555b5f',
    metalness: 0.28,
    roughness: 0.56,
  })
  root.userData.cachedAsset = true
  return root
}

function normalizeModel(source: Group, targetSize = 14) {
  const root = source.clone(true)
  prepareObject(root)
  const bounds = new Box3().setFromObject(root)
  const size = bounds.getSize(new Vector3())
  const scale = targetSize / Math.max(size.x, size.y, size.z, 0.001)
  root.scale.setScalar(scale)
  const scaledBounds = new Box3().setFromObject(root)
  const center = scaledBounds.getCenter(new Vector3())
  root.position.set(-center.x, -scaledBounds.min.y, -center.z)
  root.userData.cachedAsset = true
  return root
}

async function createBimModel() {
  const [architecture, structure] = await Promise.all([
    loadSource(BIM_ARCHITECTURE_ASSET),
    loadSource(BIM_STRUCTURE_ASSET),
  ])
  const root = new Group()
  const architectureModel = normalizeModel(architecture, 14)
  const structureModel = normalizeModel(structure, 14)
  structureModel.position.x += 7.5
  architectureModel.position.x -= 3.2
  root.add(architectureModel, structureModel)
  root.userData.cachedAsset = true
  return root
}

export async function createProfessionalModelGeometry(kind: ModelKind, dark: boolean) {
  if (['building', 'city', 'tower', 'campus', 'twin'].includes(kind))
    return createUrbanModel(kind, dark)
  if (kind === 'factory') return buildFactory(await loadSource(FACTORY_ASSET), dark)
  if (kind === 'bim') return createBimModel()
  return null
}
