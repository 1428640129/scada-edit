import { Box3, Color, type Group, type Mesh, type MeshStandardMaterial } from 'three'

interface ParkState {
  time: { value: number }
  waterCount: number
  windows: { material: MeshStandardMaterial; emissive: Color; intensity: number; opacity: number }[]
  lights: boolean
  lightLevel: { value: number }
}
const states = new WeakMap<Group, ParkState>()

/** Modify only viewer-owned materials, preserving the cached GLB and its geometry. */
export function installSoftwareParkDynamics(root: Group) {
  const state: ParkState = { time: { value: 0 }, waterCount: 0, windows: [], lights: false, lightLevel: { value: 0 } }
  root.traverse(object => {
    const mesh = object as Mesh
    if (!mesh.isMesh) return
    const isFloor = /^[AB]\d+(?:_|$)/.test(mesh.name) || /^[AB]\d+$/.test(mesh.parent?.name ?? '')
    const isGround = mesh.name === '地面' || mesh.parent?.name === '地面'
    for (const material of (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) as MeshStandardMaterial[]) {
      if (!material.isMeshStandardMaterial || material.name.replace(/\.\d+$/, '') !== 'M_24___Default') continue
      if (isFloor) {
        state.windows.push({ material, emissive: material.emissive.clone(), intensity: material.emissiveIntensity, opacity: material.opacity })
        const bounds = new Box3().setFromObject(mesh)
        material.onBeforeCompile = shader => {
          shader.uniforms.parkWindowOn = state.lightLevel
          shader.uniforms.parkFloorBase = { value: bounds.min.y }
          shader.uniforms.parkFloorHeight = { value: Math.max(.01,bounds.max.y-bounds.min.y) }
          shader.vertexShader = 'varying vec3 vParkWindowPosition;\nvarying vec3 vParkWindowNormal;\n' + shader.vertexShader
          shader.vertexShader = shader.vertexShader.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
            vParkWindowPosition = (modelMatrix * vec4(transformed,1.0)).xyz;
            vParkWindowNormal = normalize(mat3(modelMatrix) * normal);
          `)
          shader.fragmentShader = 'uniform float parkWindowOn;\nuniform float parkFloorBase;\nuniform float parkFloorHeight;\nvarying vec3 vParkWindowPosition;\nvarying vec3 vParkWindowNormal;\n' + shader.fragmentShader
          shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
            if (parkWindowOn > .5) {
              float floorY = (vParkWindowPosition.y - parkFloorBase) / parkFloorHeight;
              float across = abs(vParkWindowNormal.x) > abs(vParkWindowNormal.z) ? vParkWindowPosition.z : vParkWindowPosition.x;
              float cell = fract(across * 2.1);
              float mask = smoothstep(.08,.16,cell) * (1.0-smoothstep(.8,.9,cell));
              mask *= smoothstep(.14,.24,floorY) * (1.0-smoothstep(.75,.86,floorY));
              mask *= 1.0-smoothstep(.35,.65,abs(vParkWindowNormal.y));
              totalEmissiveRadiance *= mask;
            }
          `)
        }
        material.customProgramCacheKey = () => 'software-park-windows-v1'
        material.needsUpdate = true
      }
      if (!isGround) continue
      state.waterCount++
      material.color.set('#397f97'); material.roughness = .24; material.metalness = .12
      material.emissive.set('#04151c'); material.emissiveIntensity = .12
      material.onBeforeCompile = shader => {
        shader.uniforms.parkWaterTime = state.time
        shader.vertexShader = 'varying vec3 vParkWaterPosition;\n' + shader.vertexShader
        shader.vertexShader = shader.vertexShader.replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvParkWaterPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;')
        shader.fragmentShader = 'uniform float parkWaterTime;\nvarying vec3 vParkWaterPosition;\n' + shader.fragmentShader
        shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', `
          #include <normal_fragment_begin>
          float a = vParkWaterPosition.x * 6.0 + vParkWaterPosition.z * 3.0 + parkWaterTime * 1.3;
          float b = vParkWaterPosition.z * 9.0 - vParkWaterPosition.x * 2.0 - parkWaterTime * .9;
          vec3 ripple = vec3(cos(a) * .08 - cos(b) * .025, 0.0, cos(a) * .04 + cos(b) * .07);
          normal = normalize(normal + mat3(viewMatrix) * ripple);
          float sheen = smoothstep(.75, 1.0, sin(a) * sin(b));
          diffuseColor.rgb += vec3(.025, .04, .045) * sheen;
        `)
      }
      material.customProgramCacheKey = () => 'software-park-water-v1'
      material.needsUpdate = true
    }
  })
  states.set(root, state)
}

export function softwareParkDynamics(root?: Group) {
  const state = root && states.get(root)
  return { water: state?.waterCount ?? 0, windows: state?.windows.length ?? 0 }
}

export function updateSoftwareParkDynamics(root: Group, delta: number, waterRunning: boolean, lightsOn: boolean) {
  const state = states.get(root)
  if (!state) return false
  if (waterRunning) state.time.value += Math.max(0, Math.min(.1, delta))
  if (state.lights !== lightsOn) {
    state.lights = lightsOn
    state.lightLevel.value = lightsOn ? 1 : 0
    const warm = new Color('#ffd7a0')
    for (const window of state.windows) {
      window.material.emissive.copy(lightsOn ? warm : window.emissive)
      window.material.emissiveIntensity = lightsOn ? .65 : window.intensity
    }
  }
  return waterRunning && state.waterCount > 0
}
