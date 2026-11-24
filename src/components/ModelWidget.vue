<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, watch } from 'vue'
import {
  ACESFilmicToneMapping,
  Scene,
  PerspectiveCamera,
  WebGLRenderer,
  HemisphereLight,
  DirectionalLight,
  Box3,
  PCFSoftShadowMap,
  PMREMGenerator,
  SRGBColorSpace,
  type Texture,
  Vector3,
  type Group,
  type Object3D,
  type Mesh,
} from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { createModelGeometry, disposeModelGeometry } from '../core/industrial-model-geometry'
import { createProfessionalModelGeometry } from '../core/professional-model-assets'
import { createModelSettings } from '../core/model-catalog'
import { fitModelCamera } from '../core/model-camera'
import { createModelStage } from '../core/model-presentation'
import type { WidgetConfig } from '../core/widgets'
import AppIcon from './AppIcon.vue'

const props = defineProps<{ config: WidgetConfig; dark: boolean; preview: boolean; renderScale?: number }>()
const host = ref<HTMLDivElement>()
const error = ref('')
const ready = ref(false)
const modelSource = ref('procedural')
const assetFailed = ref(false)
let renderer: WebGLRenderer | undefined
let controls: OrbitControls | undefined
let camera: PerspectiveCamera | undefined
let scene: Scene | undefined
let model: Group | undefined
let stage: Group | undefined
let grid: Object3D | undefined
let fittingBounds = new Box3()
let fittingPoints: Vector3[] | undefined
let environment: Texture | undefined
let observer: ResizeObserver | undefined
let intersection: IntersectionObserver | undefined
let frame = 0
let lastFrameTime = 0
let visible = true
let distance = 22
let disposed = false
let rebuildVersion = 0
const settings = () => props.config.model ?? createModelSettings()
function render() {
  if (!renderer || !scene || !camera || disposed || error.value) return
  renderer.render(scene, camera)
}
function setView() {
  if (!camera || !controls || !model) return
  const box = fittingBounds
  const perspectiveDirection =
    settings().kind === 'park'
      ? new Vector3(22, 41, -40)
      : settings().kind === 'bim'
      ? new Vector3(1, 1.18, 1.22)
      : ['factory', 'hvac'].includes(settings().kind)
        ? new Vector3(1, 0.48, 1.35)
        : new Vector3(1, 0.76, 1.28)
  const direction =
    settings().view === 'front'
      ? new Vector3(0, 0.25, 1)
      : settings().view === 'top'
      ? new Vector3(0, 1, 0.001)
      : perspectiveDirection
  distance = fitModelCamera(camera, box, direction, settings().autoRotate, 1.12, fittingPoints)
  controls.target.copy(camera.position).addScaledVector(camera.getWorldDirection(new Vector3()), distance)
  controls.minDistance = distance * 0.4
  controls.maxDistance = distance * 2.4
  controls.update()
  render()
}
function installModel(next: Group) {
  if (!scene) return
  if (model) {
    scene.remove(model)
    disposeModelGeometry(model)
  }
  if (stage) {
    scene.remove(stage)
    disposeModelGeometry(stage)
  }
  model = next
  scene.add(model)
  model.updateMatrixWorld(true)
  stage = createModelStage(model, props.dark)
  fittingBounds = new Box3().setFromObject(model).union(stage.userData.fittingBounds)
  fittingPoints = undefined
  // Per-mesh bounds avoid the empty upper corners of a wide campus wasting most of its viewport.
  if (settings().kind === 'park') {
    fittingPoints = []
    model.traverse(object => {
      const mesh = object as Mesh
      if (!mesh.isMesh) return
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox()
      const box = mesh.geometry.boundingBox!
      for (const x of [box.min.x, box.max.x])
        for (const y of [box.min.y, box.max.y])
          for (const z of [box.min.z, box.max.z])
            fittingPoints!.push(new Vector3(x, y, z).applyMatrix4(mesh.matrixWorld))
    })
    const base: Box3 = stage.userData.fittingBounds
    for (const x of [base.min.x, base.max.x])
      for (const z of [base.min.z, base.max.z]) fittingPoints.push(new Vector3(x, base.max.y, z))
  }
  grid = stage.getObjectByName('model-grid')
  if (grid) grid.visible = settings().showGrid
  scene.add(stage)
  setView()
}
async function rebuild() {
  if (!scene) return
  const version = ++rebuildVersion
  ready.value = false
  assetFailed.value = false
  modelSource.value = 'procedural'
  if (renderer) renderer.toneMappingExposure = props.dark ? 0.94 : 1.08
  scene.environmentIntensity = settings().kind === 'park' ? 0.08 : 0.35
  installModel(createModelGeometry(settings().kind, props.config.color, props.dark))
  try {
    const assetModel = await createProfessionalModelGeometry(settings().kind, props.dark)
    if (assetModel) {
      if (version !== rebuildVersion || disposed || !scene) disposeModelGeometry(assetModel)
      else {
        installModel(assetModel)
        modelSource.value = 'asset'
      }
    }
  } catch (assetError) {
    if (version === rebuildVersion && !disposed) assetFailed.value = true
    console.warn('专业 3D 模型资源加载失败，已使用轻量模型。', assetError)
  } finally {
    if (version === rebuildVersion && !disposed) ready.value = true
  }
}
function animate(time: number) {
  frame = 0
  if (
    !controls ||
    !props.preview ||
    !settings().autoRotate ||
    props.config.disabled ||
    !visible ||
    document.hidden ||
    disposed ||
    error.value
  )
    return
  const delta = lastFrameTime ? Math.min(0.05, (time - lastFrameTime) / 1000) : 1 / 60
  lastFrameTime = time
  controls.update(delta)
  frame = requestAnimationFrame(animate)
}
function interaction() {
  if (!controls) return
  lastFrameTime = 0
  controls.enabled = props.preview && !props.config.disabled
  controls.autoRotate = props.preview && settings().autoRotate && !props.config.disabled
  cancelAnimationFrame(frame)
  frame = 0
  if (controls.autoRotate && visible && !document.hidden && !error.value)
    frame = requestAnimationFrame(animate)
  render()
}
function resize() {
  if (!host.value || !renderer || !camera) return
  const { clientWidth: width, clientHeight: height } = host.value
  if (!width || !height) return
  // Meta2d scales DOM widgets with CSS. Match the on-screen size, including browser DPI,
  // so enlarging the canvas redraws the model rather than stretching a low-resolution bitmap.
  const bounds = host.value.getBoundingClientRect()
  const displayScale = Math.max(1, props.renderScale ?? 1, bounds.width / width, bounds.height / height)
  const pixelRatio = Math.min(
    Math.max(window.devicePixelRatio || 1, 1) * displayScale * 1.5,
    6,
    Math.min(renderer.capabilities.maxTextureSize, 4096) / Math.max(width, height),
    Math.sqrt(12_000_000 / (width * height)),
  )
  if (Math.abs(renderer.getPixelRatio() - pixelRatio) > 0.01) renderer.setPixelRatio(pixelRatio)
  renderer.setSize(width, height, false)
  camera.aspect = width / height
  camera.updateProjectionMatrix()
  if (!props.preview) setView()
  else if (model && controls) {
    const direction = camera.position.clone().sub(controls.target)
    const zoom = distance > 0 ? direction.length() / distance : 1
    const box = fittingBounds
    distance = fitModelCamera(camera, box, direction, settings().autoRotate, 1.12, fittingPoints)
    const center = camera.position.clone().addScaledVector(camera.getWorldDirection(new Vector3()), distance)
    camera.position.sub(center).multiplyScalar(zoom).add(center)
    controls.target.copy(center)
    controls.minDistance = distance * .4
    controls.maxDistance = distance * 2.4
    controls.update()
  }
  render()
}
function contextLost(event: Event) {
  event.preventDefault()
  error.value = '3D 显示暂不可用，请重新打开画布。'
  cancelAnimationFrame(frame)
}
function contextRestored() {
  error.value = ''
  render()
  interaction()
}
onMounted(async () => {
  try {
    renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' })
    renderer.setClearColor(0x000000, 0)
    renderer.outputColorSpace = SRGBColorSpace
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = PCFSoftShadowMap
    renderer.toneMapping = ACESFilmicToneMapping
    renderer.toneMappingExposure = props.dark ? 0.94 : 1.08
    renderer.domElement.setAttribute('aria-label', '3D模型视图')
    renderer.domElement.dataset.engine = 'three.js'
    renderer.domElement.addEventListener('webglcontextlost', contextLost)
    renderer.domElement.addEventListener('webglcontextrestored', contextRestored)
    host.value!.appendChild(renderer.domElement)
    scene = new Scene()
    const room = new RoomEnvironment()
    const pmrem = new PMREMGenerator(renderer)
    environment = pmrem.fromScene(room, 0.04).texture
    scene.environment = environment
    scene.environmentIntensity = 0.35
    room.dispose()
    pmrem.dispose()
    scene.add(new HemisphereLight('#a9d9e2', '#02070d', 1.34))
    const keyLight = new DirectionalLight('#d7f2f6', 1.72)
    keyLight.position.set(15, 32, 21)
    keyLight.castShadow = true
    keyLight.shadow.mapSize.set(2048, 2048)
    keyLight.shadow.camera.left = -34
    keyLight.shadow.camera.right = 34
    keyLight.shadow.camera.top = 35
    keyLight.shadow.camera.bottom = -28
    keyLight.shadow.camera.near = 1
    keyLight.shadow.camera.far = 100
    keyLight.shadow.bias = -0.00015
    keyLight.shadow.normalBias = 0.035
    scene.add(keyLight)
    const fillLight = new DirectionalLight('#5bbed4', 0.7)
    fillLight.position.set(-8, 8, -6)
    scene.add(fillLight)
    camera = new PerspectiveCamera(36, 1, 0.1, 200)
    controls = new OrbitControls(camera, renderer.domElement)
    controls.enablePan = false
    controls.maxPolarAngle = Math.PI / 2
    controls.autoRotateSpeed = 1
    controls.addEventListener('change', render)
    resize()
    await rebuild()
    interaction()
    observer = new ResizeObserver(resize)
    observer.observe(host.value!)
    intersection = new IntersectionObserver(([entry]) => {
      visible = !!entry?.isIntersecting
      interaction()
    })
    intersection.observe(host.value!)
    document.addEventListener('visibilitychange', interaction)
    window.addEventListener('resize', resize)
  } catch {
    error.value = '当前浏览器无法启用 3D，请开启硬件加速后重试。'
  }
})
watch(
  () => JSON.stringify([settings().kind, props.config.color, props.dark]),
  () => void rebuild(),
)
watch(() => [settings().view, settings().autoRotate], setView)
watch(() => props.preview, (preview) => { if (!preview) setView() })
watch(
  () => settings().showGrid,
  (show) => {
    if (grid) grid.visible = show
    render()
  },
)
watch(() => [props.preview, props.config.disabled, settings().autoRotate], interaction)
watch(() => props.renderScale, resize, { flush: 'post' })
onBeforeUnmount(() => {
  disposed = true
  cancelAnimationFrame(frame)
  observer?.disconnect()
  intersection?.disconnect()
  document.removeEventListener('visibilitychange', interaction)
  window.removeEventListener('resize', resize)
  controls?.removeEventListener('change', render)
  controls?.dispose()
  if (model) disposeModelGeometry(model)
  if (stage) disposeModelGeometry(stage)
  renderer?.domElement.removeEventListener('webglcontextlost', contextLost)
  renderer?.domElement.removeEventListener('webglcontextrestored', contextRestored)
  renderer?.dispose()
  renderer?.forceContextLoss()
  renderer?.domElement.remove()
  environment?.dispose()
})
</script>
<template>
  <div
    class="model-viewer"
    :data-model-kind="settings().kind"
    :data-ready="ready"
    :data-model-source="modelSource"
  >
    <div ref="host" class="model-renderer" data-testid="model-renderer"></div>
    <div v-if="error" class="model-error" role="status">{{ error }}</div>
    <div v-else-if="!ready" class="model-load-status" role="status">正在载入精细模型…</div>
    <div v-else-if="assetFailed" class="model-load-status" role="status">资源未加载，显示基础模型</div>
    <button
      v-if="preview && !error"
      class="model-reset"
      aria-label="重置模型视角"
      title="重置模型视角"
      @click="setView"
    >
      <AppIcon name="reset" :size="16" />
    </button>
  </div>
</template>
