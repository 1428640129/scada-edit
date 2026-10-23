<script setup lang="ts">
import { onMounted, onBeforeUnmount, ref, watch } from 'vue'
import {
  ACESFilmicToneMapping,
  Scene,
  PerspectiveCamera,
  WebGLRenderer,
  HemisphereLight,
  DirectionalLight,
  GridHelper,
  Box3,
  PCFSoftShadowMap,
  PMREMGenerator,
  SRGBColorSpace,
  type Texture,
  Vector3,
  type Group,
} from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { createModelGeometry, disposeModelGeometry } from '../core/industrial-model-geometry'
import { createProfessionalModelGeometry } from '../core/professional-model-assets'
import { createModelSettings } from '../core/model-catalog'
import { fitModelCamera } from '../core/model-camera'
import type { WidgetConfig } from '../core/widgets'
import AppIcon from './AppIcon.vue'

const props = defineProps<{ config: WidgetConfig; dark: boolean; preview: boolean }>()
const host = ref<HTMLDivElement>()
const error = ref('')
const ready = ref(false)
let renderer: WebGLRenderer | undefined
let controls: OrbitControls | undefined
let camera: PerspectiveCamera | undefined
let scene: Scene | undefined
let model: Group | undefined
let grid: GridHelper | undefined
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
  const box = new Box3().setFromObject(model)
  const center = box.getCenter(new Vector3())
  const perspectiveDirection =
    settings().kind === 'bim'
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
  distance = fitModelCamera(camera, box, direction, settings().autoRotate)
  controls.target.copy(center)
  controls.minDistance = distance * 0.4
  controls.maxDistance = distance * 2.4
  controls.update()
  render()
}
async function rebuild() {
  if (!scene) return
  const version = ++rebuildVersion
  ready.value = false
  if (renderer) renderer.toneMappingExposure = props.dark ? 0.92 : 1.08
  if (model) {
    scene.remove(model)
    disposeModelGeometry(model)
  }
  if (grid) {
    scene.remove(grid)
    grid.geometry.dispose()
    ;(Array.isArray(grid.material) ? grid.material : [grid.material]).forEach((m) => m.dispose())
  }
  model = createModelGeometry(settings().kind, props.config.color, props.dark)
  scene.add(model)
  grid = new GridHelper(
    20,
    20,
    '#238bb3',
    props.dark ? '#153a50' : '#1b5067',
  )
  grid.position.y = -0.56
  grid.visible = settings().showGrid
  ;(Array.isArray(grid.material) ? grid.material : [grid.material]).forEach((item) => {
    item.transparent = true
    item.opacity = props.dark ? 0.42 : 0.36
  })
  scene.add(grid)
  setView()
  try {
    const assetModel = await createProfessionalModelGeometry(settings().kind, props.dark)
    if (assetModel && version === rebuildVersion && !disposed && scene) {
      if (model) {
        scene.remove(model)
        disposeModelGeometry(model)
      }
      model = assetModel
      scene.add(model)
      setView()
    }
  } catch (assetError) {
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
  renderer.setSize(width, height, false)
  camera.aspect = width / height
  camera.updateProjectionMatrix()
  if (!props.preview) setView()
  else if (model && controls) {
    const direction = camera.position.clone().sub(controls.target)
    const zoom = distance > 0 ? direction.length() / distance : 1
    const box = new Box3().setFromObject(model)
    const center = box.getCenter(new Vector3())
    distance = fitModelCamera(camera, box, direction, settings().autoRotate)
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
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5))
    renderer.setClearColor(0x000000, 0)
    renderer.outputColorSpace = SRGBColorSpace
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = PCFSoftShadowMap
    renderer.toneMapping = ACESFilmicToneMapping
    renderer.toneMappingExposure = props.dark ? 0.92 : 1.08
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
    room.dispose()
    pmrem.dispose()
    scene.add(new HemisphereLight('#c9eeff', '#07131d', 1.25))
    const keyLight = new DirectionalLight('#d7f3ff', 2.85)
    keyLight.position.set(9, 15, 10)
    keyLight.castShadow = true
    keyLight.shadow.mapSize.set(2048, 2048)
    keyLight.shadow.camera.left = -14
    keyLight.shadow.camera.right = 14
    keyLight.shadow.camera.top = 14
    keyLight.shadow.camera.bottom = -14
    keyLight.shadow.camera.near = 1
    keyLight.shadow.camera.far = 45
    keyLight.shadow.bias = -0.00045
    scene.add(keyLight)
    const fillLight = new DirectionalLight('#39bde8', 1.35)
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
    ready.value = true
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
onBeforeUnmount(() => {
  disposed = true
  cancelAnimationFrame(frame)
  observer?.disconnect()
  intersection?.disconnect()
  document.removeEventListener('visibilitychange', interaction)
  controls?.removeEventListener('change', render)
  controls?.dispose()
  if (model) disposeModelGeometry(model)
  if (grid) {
    grid.geometry.dispose()
    ;(Array.isArray(grid.material) ? grid.material : [grid.material]).forEach((m) => m.dispose())
  }
  renderer?.domElement.removeEventListener('webglcontextlost', contextLost)
  renderer?.domElement.removeEventListener('webglcontextrestored', contextRestored)
  renderer?.dispose()
  renderer?.forceContextLoss()
  renderer?.domElement.remove()
  environment?.dispose()
})
</script>
<template>
  <div class="model-viewer" :data-model-kind="settings().kind" :data-ready="ready">
    <div ref="host" class="model-renderer" data-testid="model-renderer"></div>
    <div v-if="error" class="model-error" role="status">{{ error }}</div>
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
