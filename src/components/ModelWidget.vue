<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import {
  ACESFilmicToneMapping,
  Color, Fog,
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
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { createModelGeometry, disposeModelGeometry } from '../core/industrial-model-geometry'
import { createProfessionalModelGeometry } from '../core/professional-model-assets'
import { createModelSettings } from '../core/model-catalog'
import { fitModelCamera } from '../core/model-camera'
import { createModelStage } from '../core/model-presentation'
import { exportMatteChillerPlant, updateMatteChillerPlant } from '../core/matte-chiller-plant'
import { softwareParkDynamics, updateSoftwareParkDynamics } from '../core/software-park-dynamics'
import { isRealisticModel, realisticModelKinds, realisticScenes } from '../core/realistic-scene-catalog'
import { isEnvironmentModel } from '../core/environment-catalog'
import { updateEnvironmentScene, resetEnvironmentMotion, exportEnvironmentScene, environmentElevator, selectEnvironmentElevatorFloor, setEnvironmentElevatorRunning, environmentElectrical } from '../core/environment-scenes'
import type { ElevatorSnapshot } from '../core/office-elevator'
import type { ElectricalSnapshot } from '../core/electrical-room-dynamics'
import { exportRealisticScene, updateRealisticScene, resetRealisticSceneMotion } from '../core/realistic-scenes'
import type { WidgetConfig } from '../core/widgets'
import { smartParkDevices, smartParkSprinklerIds, updateSmartPark } from '../core/smart-park'
import SmartParkOverlay from './SmartParkOverlay.vue'
import AppIcon from './AppIcon.vue'

const props = defineProps<{ config: WidgetConfig; dark: boolean; preview: boolean; renderScale?: number }>()
const host = ref<HTMLDivElement>()
const error = ref('')
const ready = ref(false)
const modelSource = ref('procedural')
const assetFailed = ref(false)
const manualRunning = ref<boolean>()
const manualWater = ref<boolean>(), manualLights = ref<boolean>()
const exporting = ref(false)
const exportError = ref('')
const parkViewport = ref({width:1920,height:1080})
const parkPoints = ref<{id:string;x:number;y:number;visible:boolean}[]>([])
const stoppedSprinklers = ref<string[]>([])
const elevator = ref<ElevatorSnapshot>()
const electrical = ref<ElectricalSnapshot>()
const elevatorPhaseNames={idle:'就绪',closing:'关门中',moving:'运行中',opening:'开门中',waiting:'停靠中',paused:'已暂停'}
const electricalPhaseNames={off:'已断电',starting:'送电中',on:'通电运行',stopping:'断电中'}
let hemisphere: HemisphereLight | undefined
let keyLight: DirectionalLight | undefined
let fillLight: DirectionalLight | undefined
let renderer: WebGLRenderer | undefined
let composer: EffectComposer | undefined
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
const isPlant = () => settings().kind === 'chiller-plant'
const isEnvironment = () => isEnvironmentModel(settings().kind)
const isElectrical = () => settings().kind==='environment-electrical'
const isScene = () => isEnvironment() || (realisticModelKinds as readonly string[]).includes(settings().kind)
const environmentDefinition = computed(()=>realisticScenes.find(scene=>scene.kind===settings().kind))
const isMatte = () => isRealisticModel(settings().kind)
const hasSceneProcess = () => isScene() && !!model?.userData.animated
const hasProcess = () => isPlant() && model?.userData.animated !== false
const processRunning = () => manualRunning.value ?? settings().processRunning ?? true
const isPark = () => settings().kind === 'park'
const isSmartPark = () => settings().kind === 'smart-park'
const waterRunning = () => manualWater.value ?? (isScene() || isSmartPark() ? settings().sceneWaterRunning : settings().parkWaterRunning) ?? true
const lightsOn = () => manualLights.value ?? (isScene() || isSmartPark() ? settings().sceneLightsOn : settings().parkLightsOn) ?? false
const activeSprinklers = computed(()=>waterRunning()?smartParkSprinklerIds.filter(id=>!stoppedSprinklers.value.includes(id)):[])
function allParkWater(on:boolean){stoppedSprinklers.value=[];manualWater.value=on;interaction()}
function parkSpray(id:string,on:boolean){
  if(!smartParkSprinklerIds.includes(id))return
  if(on&&!waterRunning()){stoppedSprinklers.value=smartParkSprinklerIds.filter(other=>other!==id);manualWater.value=true}
  else stoppedSprinklers.value=on?stoppedSprinklers.value.filter(other=>other!==id):[...new Set([...stoppedSprinklers.value,id])]
  interaction()
}
function focusParkDevice(id:string){
  const d=smartParkDevices.find(d=>d.id===id)
  if(!d||!camera||!controls)return
  // Keep the view still while opening a pin. Bring an off-screen device into view when needed.
  const p=new Vector3(...d.position).project(camera)
  if(p.x<-.5||p.x>.5||p.y<-.7||p.y>.6){const target=new Vector3(...d.position),delta=target.sub(controls.target);delta.y=0;camera.position.add(delta);controls.target.add(delta);controls.update();render()}
}
function elevatorFloor(floor:number){
  if(!model||!props.preview||props.config.disabled)return
  selectEnvironmentElevatorFloor(model,floor);interaction()
}
function elevatorRun(on:boolean){
  if(!model||!props.preview||props.config.disabled)return
  setEnvironmentElevatorRunning(model,on);interaction()
}
const hasParkWater = () => isPark() && softwareParkDynamics(model).water > 0
const hasParkLights = () => isPark() && softwareParkDynamics(model).windows > 0
function render() {
  if (!renderer || !scene || !camera || disposed || error.value) return
  if(composer)composer.render();else renderer.render(scene, camera)
  if(isEnvironment()){
    const next=environmentElevator(model)
    if(JSON.stringify(elevator.value)!==JSON.stringify(next))elevator.value=next
    const power=environmentElectrical(model)
    if(JSON.stringify(electrical.value)!==JSON.stringify(power))electrical.value=power
  }else if(elevator.value)elevator.value=undefined
  if(!isEnvironment()&&electrical.value)electrical.value=undefined
  if(isSmartPark()&&settings().smartParkDashboard){
    const next=smartParkDevices.map(d=>{const p=new Vector3(...d.position).project(camera!);return {id:d.id,x:(p.x+1)/2,y:(1-p.y)/2,visible:p.z>-1&&p.z<1&&Math.abs(p.x)<.55&&Math.abs(p.y)<.78}})
    if(next.some((p,i)=>Math.abs(p.x-(parkPoints.value[i]?.x??-2))>1e-5||Math.abs(p.y-(parkPoints.value[i]?.y??-2))>1e-5||p.visible!==parkPoints.value[i]?.visible))parkPoints.value=next
  }
}
function disposeComposer(){if(composer){composer.passes.forEach(pass=>pass.dispose());composer.dispose();composer=undefined}}
function configureComposer(){
  disposeComposer()
  if(!renderer||!scene||!camera||!isScene())return
  if(isEnvironment()&&['environment-park','environment-campus'].includes(settings().kind))return
  composer=new EffectComposer(renderer)
  composer.renderTarget1.samples=composer.renderTarget2.samples=4
  composer.addPass(new RenderPass(scene,camera))
  const ao=new SSAOPass(scene,camera,1,1,16);ao.kernelRadius=.55;ao.minDistance=.0005;ao.maxDistance=.045
  composer.addPass(ao);composer.addPass(new OutputPass())
  composer.setSize(host.value?.clientWidth||1,host.value?.clientHeight||1)
}
function setView() {
  if (!camera || !controls || !model) return
  camera.fov=isEnvironment()?48:36;camera.updateProjectionMatrix()
  if(isEnvironment()&&model.userData.environmentCamera){
    const view=model.userData.environmentCamera
    controls.target.fromArray(view.target)
    const vector=settings().view==='top'?new Vector3(0,42,.01):settings().view==='front'?new Vector3(0,7,27):new Vector3(...view.position).sub(controls.target)
    vector.multiplyScalar(Math.max(1,(16/9)/camera.aspect));camera.position.copy(controls.target).add(vector)
    distance=vector.length();controls.minDistance=distance*.24;controls.maxDistance=distance*1.65;camera.near=.05;camera.far=250;camera.updateProjectionMatrix();controls.update();render();return
  }
  if(isSmartPark()){
    controls.target.set(0,.2,2)
    const direction=settings().view==='top'?new Vector3(0,39,.01):settings().view==='front'?new Vector3(0,11,34):new Vector3(5,26,31)
    direction.multiplyScalar(Math.max(1,(16/9)/camera.aspect));camera.position.copy(controls.target).add(direction)
    distance=direction.length();controls.minDistance=distance*.42;controls.maxDistance=distance*1.9;controls.update();render();return
  }
  const box = fittingBounds
  const perspectiveDirection =
    isPlant() ? new Vector3(5, 16, 27) : isScene() ? settings().kind === 'realistic-building' ? new Vector3(11,13,28) : new Vector3(10,19,26) : settings().kind === 'park'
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
  fittingBounds = isSmartPark() || isEnvironment() ? stage.userData.fittingBounds.clone() : new Box3().setFromObject(model).union(stage.userData.fittingBounds)
  fittingPoints = undefined
  // Per-mesh bounds avoid the empty upper corners of a wide campus wasting most of its viewport.
  if (settings().kind === 'park' || (isMatte() && !isEnvironment())) {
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
  configureComposer()
  if (renderer) renderer.toneMappingExposure = props.dark ? 0.94 : 1.08
  if (isMatte() && renderer) renderer.toneMappingExposure = .96
  if(isSmartPark()&&renderer)renderer.toneMappingExposure=.92
  scene.background=isSmartPark()?new Color('#9aada0'):null
  scene.fog=isSmartPark()?new Fog('#a7b6ac',38,85):null
  scene.environmentIntensity = settings().kind === 'park' ? 0.08 : 0.35
  if (isMatte()) scene.environmentIntensity = .45
  hemisphere?.color.set(isSmartPark()?'#deecff':isMatte() ? '#eef2f8' : '#a9d9e2')
  hemisphere?.groundColor.set(isSmartPark()?'#65774a':isMatte() ? '#9b9b95' : '#02070d')
  if (hemisphere) hemisphere.intensity = isSmartPark()?1.5:isScene() ? 1.05 : isPlant() ? 1.6 : 1.34
  keyLight?.color.set(isSmartPark()?'#fff6dd':isMatte() ? '#fff7ed' : '#d7f2f6')
  if (keyLight) {
    keyLight.intensity = isScene() ? 1.9 : isPlant() ? 2.1 : 1.72
    keyLight.position.set(isMatte() ? -9 : 15, 24, 15)
    const extent = isMatte() ? 15 : 34
    Object.assign(keyLight.shadow.camera, { left: -extent, right: extent, top: isMatte() ? extent : 35, bottom: isMatte() ? -extent : -28 })
    keyLight.shadow.camera.updateProjectionMatrix()
    if(isSmartPark()){keyLight.intensity=3.1;keyLight.position.set(-14,29,9);Object.assign(keyLight.shadow.camera,{left:-30,right:30,top:30,bottom:-30});keyLight.shadow.camera.updateProjectionMatrix()}
  }
  fillLight?.color.set(isMatte() ? '#e2eaff' : '#5bbed4')
  if (fillLight) fillLight.intensity = isScene() ? .55 : isPlant() ? .9 : .7
  if(isSmartPark()&&fillLight){fillLight.color.set('#dce7ee');fillLight.intensity=.25}
  if(isEnvironment()){
    const outside=['environment-park','environment-campus'].includes(settings().kind)
    scene.background=new Color(outside?'#a6b8b4':'#48575b');scene.fog=new Fog(outside?'#a6b8b4':'#566562',outside?48:38,outside?110:90)
    scene.environmentIntensity=outside?.42:.7
    if(renderer)renderer.toneMappingExposure=outside?.94:.88
    if(hemisphere){hemisphere.color.set('#e3edfa');hemisphere.groundColor.set(outside?'#687a4d':'#5f6b66');hemisphere.intensity=outside?1.6:1.2}
    if(keyLight){keyLight.color.set('#fff4dd');keyLight.intensity=outside?3.4:2.8;keyLight.position.set(-12,25,13);const extent=outside?32:17;Object.assign(keyLight.shadow.camera,{left:-extent,right:extent,top:extent,bottom:-extent});keyLight.shadow.camera.updateProjectionMatrix()}
    if(fillLight){fillLight.color.set('#cfdeed');fillLight.intensity=outside?.2:.5}
    if(settings().kind==='environment-building'){
      scene.background=new Color('#203648');scene.fog=new Fog('#375369',48,150)
      scene.environmentIntensity=.85
      hemisphere?.groundColor.set('#4c6271');keyLight?.color.set('#dbeaff');fillLight?.color.set('#81bddd')
      if(fillLight)fillLight.intensity=.65
    }
  }
  manualRunning.value = undefined
  manualWater.value = undefined; manualLights.value = undefined
  stoppedSprinklers.value=[]
  installModel(createModelGeometry(settings().kind, props.config.color, props.dark, settings().part))
  if(isSmartPark()&&model)updateSmartPark(model,0,activeSprinklers.value,lightsOn())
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
    if (version === rebuildVersion && !disposed) { ready.value = true; interaction() }
  }
}
function animate(time: number) {
  frame = 0
  if (
    !controls ||
    !props.preview ||
    props.config.disabled ||
    !visible ||
    document.hidden ||
    disposed ||
    error.value
  )
    return
  const delta = lastFrameTime ? Math.min(0.05, (time - lastFrameTime) / 1000) : 1 / 60
  lastFrameTime = time
  const moving = isSmartPark() && model ? updateSmartPark(model,delta,activeSprinklers.value,lightsOn()) : isPlant() && model
    ? updateMatteChillerPlant(model, delta, processRunning(), settings().processSpeed, settings().flowReverse)
    : isEnvironment() && model ? updateEnvironmentScene(model,delta,processRunning(),waterRunning(),lightsOn())
    : isScene() && model ? updateRealisticScene(model,delta,processRunning(),waterRunning(),lightsOn())
    : isPark() && model ? updateSoftwareParkDynamics(model, delta, waterRunning(), lightsOn())
    : false
  if (controls.autoRotate) controls.update(delta)
  render()
  if (controls.autoRotate || moving || ((hasProcess() || hasSceneProcess()) && processRunning())) frame = requestAnimationFrame(animate)
}
function interaction() {
  if (!controls) return
  lastFrameTime = 0
  controls.enabled = props.preview && !props.config.disabled
  controls.autoRotate = props.preview && settings().autoRotate && !props.config.disabled
  if (isPark() && model) updateSoftwareParkDynamics(model, 0, false, lightsOn())
  if (isEnvironment() && model) updateEnvironmentScene(model,0,props.preview&&processRunning(),false,lightsOn())
  else if (isScene() && model) updateRealisticScene(model,0,false,false,lightsOn())
  if(isSmartPark()&&model)updateSmartPark(model,0,activeSprinklers.value,lightsOn())
  cancelAnimationFrame(frame)
  frame = 0
  if (props.preview && !props.config.disabled && (controls.autoRotate || hasProcess() || hasSceneProcess() || (isSmartPark()&&activeSprinklers.value.length>0) || ((hasParkWater() || (isScene() && model?.userData.hasWater)) && waterRunning())) && visible && !document.hidden && !error.value)
    frame = requestAnimationFrame(animate)
  render()
}
async function downloadModel() {
  if (!model || exporting.value) return
  exporting.value = true; exportError.value = ''
  try {
    const buffer = isEnvironment() ? await exportEnvironmentScene(model) : isScene() ? await exportRealisticScene(model) : await exportMatteChillerPlant(model)
    const url = URL.createObjectURL(new Blob([buffer], { type: 'model/gltf-binary' }))
    const link = document.createElement('a'); link.href = url; link.download = isScene() ? `${settings().kind}.glb` : `matte-chiller-${settings().part ?? 'plant'}.glb`; link.click()
    setTimeout(() => URL.revokeObjectURL(url), 30_000)
  } catch (cause) {
    exportError.value = '模型导出失败，请重试。'
    console.error('冷站模型导出失败', cause)
  } finally { exporting.value = false }
}
function resize() {
  if (!host.value || !renderer || !camera) return
  const { clientWidth: width, clientHeight: height } = host.value
  if (!width || !height) return
  parkViewport.value={width,height}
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
  if(composer){composer.setPixelRatio(renderer.getPixelRatio());composer.setSize(width,height)}
  camera.aspect = width / height
  camera.updateProjectionMatrix()
  if (!props.preview) setView()
  else if (model && controls && !isSmartPark() && !isEnvironment()) {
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
    hemisphere = new HemisphereLight('#a9d9e2', '#02070d', 1.34)
    scene.add(hemisphere)
    keyLight = new DirectionalLight('#d7f2f6', 1.72)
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
    fillLight = new DirectionalLight('#5bbed4', 0.7)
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
  () => JSON.stringify([settings().kind, settings().part, props.config.color, props.dark]),
  () => void rebuild(),
)
watch(() => [settings().view, settings().autoRotate], setView)
watch(() => props.preview, (preview) => { if (!preview) {
  if(isEnvironment()&&model)resetEnvironmentMotion(model)
  else if(isScene()&&model)resetRealisticSceneMotion(model)
  manualWater.value = undefined; manualLights.value = undefined; manualRunning.value = undefined; setView()
  stoppedSprinklers.value=[]
} })
watch(
  () => settings().showGrid,
  (show) => {
    if (grid) grid.visible = show
    render()
  },
)
watch(() => [props.preview, props.config.disabled, settings().autoRotate], interaction)
watch(() => [settings().processRunning, settings().processSpeed, settings().flowReverse], () => {
  manualRunning.value = undefined; interaction()
})
watch(manualRunning, interaction)
watch(() => [settings().parkWaterRunning, settings().parkLightsOn, settings().sceneWaterRunning, settings().sceneLightsOn], () => {
  manualWater.value = undefined; manualLights.value = undefined; stoppedSprinklers.value=[]; interaction()
})
watch([manualWater, manualLights], interaction)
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
  disposeComposer()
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
    :data-process-running="hasProcess() && preview && processRunning() && !config.disabled"
    :data-water-running="hasParkWater() && preview && waterRunning() && !config.disabled"
    :data-lights-on="isPark() && lightsOn()"
    :data-realistic-scene="isMatte()"
    :data-scene-running="hasSceneProcess() && preview && processRunning() && !config.disabled"
    :data-scene-water="isScene() && model?.userData.hasWater && preview && waterRunning() && !config.disabled"
    :data-scene-lights="isScene() && lightsOn()"
    :data-smart-park-water="isSmartPark() && activeSprinklers.length > 0"
    :data-smart-park-lights="isSmartPark() && lightsOn()"
    :data-realistic-environment="isEnvironment()"
    :data-elevator-floor="elevator?.floor"
    :data-elevator-target="elevator?.target"
    :data-elevator-phase="elevator?.phase"
    :data-elevator-position="elevator?.position"
    :data-electrical-phase="electrical?.phase"
    :data-electrical-level="electrical?.level"
  >
    <div ref="host" class="model-renderer" data-testid="model-renderer"></div>
    <div v-if="isEnvironment() && ready && !error" class="environment-scene-shade"></div>
    <div v-if="isEnvironment() && ready && !error" class="environment-scene-caption"><small>REALISTIC ENVIRONMENT / DIGITAL TWIN</small><strong>{{config.title || environmentDefinition?.name}}</strong><span>{{environmentDefinition?.description}}</span></div>
    <div v-if="isEnvironment() && ready && !error" class="environment-scene-guide"><span>拖动旋转 · 滚轮缩放</span><small>三维场景示例</small></div>
    <div v-if="isEnvironment() && elevator && ready && !error" class="environment-elevator-panel" aria-label="办公楼电梯控制" @pointerdown.stop>
      <div class="elevator-heading"><span>智能电梯</span><strong>{{elevator.position.toFixed(1)}}<small> F</small></strong></div>
      <div class="elevator-status" role="status">{{elevatorPhaseNames[elevator.phase]}}<span>目标 {{elevator.target}}F</span></div>
      <div class="elevator-floor-picker" role="group" aria-label="选择电梯楼层"><button v-for="floor in 5" :key="floor" :class="{active:elevator.target===floor}" :disabled="!preview||config.disabled" :aria-label="'电梯前往'+floor+'层'" @click="elevatorFloor(floor)">{{floor}}F</button></div>
      <button class="elevator-auto" :disabled="!preview||config.disabled" :aria-label="elevator.running?'暂停办公楼电梯':'运行办公楼电梯'" @click="elevatorRun(!elevator.running)">{{elevator.running?'暂停电梯':'自动巡层'}}</button>
    </div>
    <div v-if="electrical && ready && !error" class="environment-electrical-panel" aria-label="变配电室运行状态" :data-energized="electrical.energized">
      <div class="electrical-panel-heading"><span>配电运行</span><strong>{{electricalPhaseNames[electrical.phase]}}</strong></div>
      <div class="electrical-panel-row"><span>高低压柜</span><b>{{electrical.cabinets}} 台</b></div>
      <div class="electrical-panel-row"><span>干式变压器</span><b>{{electrical.transformers}} 台 · {{electrical.energized?'运行':'停止'}}</b></div>
      <div class="electrical-power-track"><i :style="{width:`${electrical.level*100}%`}"></i></div>
      <p>{{electrical.energized?'柜体仪表、指示灯与线路流光运行中':'送电后显示设备运行效果'}}</p><small>场景仿真 · 仪表为示意显示</small>
    </div>
    <SmartParkOverlay v-if="isSmartPark() && settings().smartParkDashboard && ready && !error" :width="parkViewport.width" :height="parkViewport.height" :points="parkPoints" :active="activeSprinklers" :lights="lightsOn()" :interactive="preview && !config.disabled" @spray="parkSpray" @all-water="allParkWater" @lights="manualLights=$event" @reset="setView" @focus="focusParkDevice" />
    <div v-if="isSmartPark() && !settings().smartParkDashboard && preview && ready && !error" class="plant-model-tools" @pointerdown.stop>
      <button :disabled="config.disabled" :aria-label="activeSprinklers.length?'关闭全部公园喷灌':'开启全部公园喷灌'" @click="allParkWater(!activeSprinklers.length)">{{activeSprinklers.length?'停止喷灌':'启动喷灌'}}</button>
      <button :disabled="config.disabled" :aria-label="lightsOn()?'关闭公园照明':'开启公园照明'" @click="manualLights=!lightsOn()">{{lightsOn()?'关闭照明':'开启照明'}}</button>
    </div>
    <div v-if="error" class="model-error" role="status">{{ error }}</div>
    <div v-else-if="!ready" class="model-load-status" role="status">正在载入精细模型…</div>
    <div v-else-if="assetFailed" class="model-load-status" role="status">资源未加载，显示基础模型</div>
    <div v-if="isPlant() && ready && !error" class="plant-model-tools" @pointerdown.stop>
      <button v-if="preview && hasProcess()" :disabled="config.disabled" :aria-label="processRunning() ? '停止三维冷站' : '启动三维冷站'" @click="manualRunning = !processRunning()">{{ processRunning() ? '停止冷站' : '启动冷站' }}</button>
      <button :disabled="exporting" aria-label="导出冷站GLB模型" @click="downloadModel">{{ exporting ? '正在导出…' : '导出 GLB' }}</button>
    </div>
    <div v-if="isPark() && preview && ready && !error && (hasParkWater() || hasParkLights())" class="plant-model-tools" @pointerdown.stop>
      <button v-if="hasParkWater()" :disabled="config.disabled" :aria-label="waterRunning() ? '停止三维园区水景' : '启动三维园区水景'" @click="manualWater = !waterRunning()">{{ waterRunning() ? '停止水景' : '启动水景' }}</button>
      <button v-if="hasParkLights()" :disabled="config.disabled" :aria-label="lightsOn() ? '关闭三维园区灯光' : '开启三维园区灯光'" @click="manualLights = !lightsOn()">{{ lightsOn() ? '关闭灯光' : '开启灯光' }}</button>
    </div>
    <div v-if="isScene() && ready && !error" class="plant-model-tools" @pointerdown.stop>
      <button v-if="preview && hasSceneProcess()" :disabled="config.disabled" :aria-label="isElectrical()?(processRunning()?'变配电室断电':'变配电室送电'):(processRunning() ? '停止场景设备' : '启动场景设备')" @click="manualRunning = !processRunning()">{{isElectrical()?(processRunning()?'断电':'送电'):(processRunning() ? '停止设备' : '启动设备')}}</button>
      <button v-if="preview && model?.userData.hasWater" :disabled="config.disabled" :aria-label="waterRunning() ? '停止场景水景' : '启动场景水景'" @click="manualWater = !waterRunning()">{{ waterRunning() ? '停止水景' : '启动水景' }}</button>
      <button v-if="preview && model?.userData.hasLights" :disabled="config.disabled" :aria-label="lightsOn() ? '关闭场景灯光' : '开启场景灯光'" @click="manualLights = !lightsOn()">{{ lightsOn() ? '关闭灯光' : '开启灯光' }}</button>
      <button :disabled="exporting" aria-label="导出写实场景GLB" @click="downloadModel">{{ exporting ? '正在导出…' : '导出 GLB' }}</button>
    </div>
    <div v-if="exportError" class="model-load-status" role="status">{{ exportError }}</div>
    <button
      v-if="preview && !error && !(isSmartPark() && settings().smartParkDashboard)"
      class="model-reset"
      aria-label="重置模型视角"
      title="重置模型视角"
      @click="setView"
    >
      <AppIcon name="reset" :size="16" />
    </button>
  </div>
</template>
