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
import { addArchitecturalEdges } from './model-presentation'
import { installSoftwareParkDynamics } from './software-park-dynamics'

const loader = new GLTFLoader()
const sourceCache = new Map<string, Promise<Group>>()

const assetBase = `${import.meta.env.BASE_URL}models/`
const URBAN_ASSET = `${assetBase}urban-apartments/urban-apartments.gltf`
const FACTORY_ASSET = `${assetBase}factory-facade/factory-facade.gltf`
const BIM_ARCHITECTURE_ASSET = `${assetBase}bim-sample/architecture.glb`
const BIM_STRUCTURE_ASSET = `${assetBase}bim-sample/structural.glb`
const PARK_ASSET = `${assetBase}software-park/software-park.glb`

interface BuildingOptions {
  widthModules: number
  depthModules: number
  floors: number
  digital?: boolean
}

function loadSource(url: string) {
  let promise = sourceCache.get(url)
  if (!promise) {
    promise = loader.loadAsync(url).then((gltf) => gltf.scene).catch(error => {
      sourceCache.delete(url)
      throw error
    })
    sourceCache.set(url, promise)
  }
  return promise
}

function prepareObject(object: Object3D, digital = false) {
  object.traverse((child) => {
    const mesh = child as Mesh
    if (!mesh.isMesh) return
    mesh.userData.sharedGeometry = true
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
          ? digital ? '#73c5d6' : '#73a9b9'
          : isFrame
            ? digital ? '#74bec9' : '#7896a3'
            : isFacade
              ? digital ? '#426e82' : '#668798'
              : digital ? '#507d8d' : '#7896a3',
      )
      material.emissive.set(
        isGlass ? '#0a3540' : isFrame ? '#0b2a34' : '#0b2a35',
      )
      material.emissiveIntensity = digital ? 0.3 : 0.18
      material.metalness = 0.04
      material.roughness = isGlass ? 0.72 : 0.76
      if (isGlass) {
        material.transparent = true
        material.opacity = digital ? 0.42 : 0.32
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

  const roofColor = options.digital ? '#315d71' : '#567685'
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
    color: dark ? '#0b2028' : '#29434e',
    metalness: 0.06,
    roughness: 0.94,
    emissive: '#06151a',
  })
  const frame = {
    color: digital ? '#56d6df' : '#39a8b4',
    emissive: '#07404c',
    metalness: 0.12,
    roughness: 0.72,
  }
  box(target, [width, 0.055, 0.075], [0, -0.07, depth / 2], frame)
  box(target, [width, 0.055, 0.075], [0, -0.07, -depth / 2], frame)
  box(target, [0.075, 0.055, depth], [width / 2, -0.07, 0], frame)
  box(target, [0.075, 0.055, depth], [-width / 2, -0.07, 0], frame)
  target.userData.groundBounds = new Box3(
    new Vector3(-width / 2, -0.46, -depth / 2), new Vector3(width / 2, -0.06, depth / 2),
  )
}

/** Reuse the delivered park geometry; all palette changes stay local to each viewer. */
async function createSoftwarePark(dark: boolean) {
  const root = (await loadSource(PARK_ASSET)).clone(true)
  root.updateMatrixWorld(true)
  const bounds = new Box3().setFromObject(root)
  const size = bounds.getSize(new Vector3())
  const center = bounds.getCenter(new Vector3())
  const ground = root.getObjectByName('地面')
  const groundBounds = ground ? new Box3().setFromObject(ground) : bounds
  const scale = 30 / Math.max(size.x, size.z, 0.001)
  root.scale.multiplyScalar(scale)
  root.position.set(-center.x * scale, -groundBounds.max.y * scale, -center.z * scale)
  root.traverse(object => {
    object.visible = true
    const mesh = object as Mesh
    if (!mesh.isMesh) return
    mesh.userData.sharedGeometry = true
    // GLTFLoader splits multi-material nodes into child meshes; inspect the owning node as well.
    const isFloor = /^[AB]\d+(?:_|$)/.test(mesh.name) || /^[AB]\d+$/.test(mesh.parent?.name ?? '')
    const isBasement = /负[一二]/.test(mesh.name) || /负[一二]/.test(mesh.parent?.name ?? '')
    mesh.userData.skipArchitecturalEdges = !isFloor
    mesh.castShadow = isFloor
    mesh.receiveShadow = !isFloor
    const original = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    const materials = original.map(entry => {
      const material = entry.clone() as MeshStandardMaterial
      // Exported names may carry Blender's .001 suffix.
      const name = material.name.replace(/\.\d+$/, '')
      const facade = isFloor && name === 'M_24___Default'
      material.metalness = 0.04
      material.roughness = facade ? 0.48 : 0.8
      if (isFloor || isBasement) {
        material.color.set(facade ? '#285d75' : name === 'M_22___Default' ? '#607c8b' : '#b0c3cc')
        material.emissive.set(facade ? '#041722' : '#071820')
        material.emissiveIntensity = 0.08
        // Solid slabs and roofs occlude hidden floors. Making every surface transparent
        // accumulates distant edges into the white haze seen in the previous presentation.
        material.transparent = facade
        material.opacity = facade ? 0.9 : 1
        material.depthWrite = !facade
      } else {
        const green = name === 'M_19___Default' || name.startsWith('grass')
        material.color.set(green ? '#527b39' : name === 'M_20___Default' ? '#0b1e29' : dark ? '#3e5660' : '#58727c')
        material.emissive.set(green ? '#04120f' : '#030d11')
        material.emissiveIntensity = 0.05
        material.metalness = 0
        material.roughness = 0.98
      }
      return material
    })
    mesh.material = Array.isArray(mesh.material) ? materials : materials[0]!
  })
  // Match the reference's basement cutaway without changing the source asset.
  for (const name of ['负一', '负二']) {
    const basement = root.getObjectByName(name)
    if (basement) basement.position.y -= 1.28 / scale
  }
  root.updateMatrixWorld(true)
  root.userData.groundBounds = ground ? new Box3().setFromObject(ground) : new Box3().setFromObject(root)
  installSoftwareParkDynamics(root)
  addArchitecturalEdges(root)
  return root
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
  return root
}

export async function createProfessionalModelGeometry(kind: ModelKind, dark: boolean) {
  if (kind === 'park') return createSoftwarePark(dark)
  const model = ['building', 'city', 'tower', 'campus', 'twin'].includes(kind)
    ? await createUrbanModel(kind, dark)
    : kind === 'factory' ? buildFactory(await loadSource(FACTORY_ASSET), dark)
    : kind === 'bim' ? await createBimModel() : null
  if (model) addArchitecturalEdges(model, kind === 'twin')
  return model
}
