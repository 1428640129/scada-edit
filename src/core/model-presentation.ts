import {
  AdditiveBlending,
  Box3,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  EdgesGeometry,
  Group,
  LineBasicMaterial,
  LineLoop,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  Vector3,
  WireframeGeometry,
} from 'three'

/** Subtle creases and a faint triangulated skin, as used by the software park scene. */
export function addArchitecturalEdges(root: Group, digital = false, wireframe = false) {
  const edges = new Map<BufferGeometry, EdgesGeometry>()
  const wires = new Map<BufferGeometry, WireframeGeometry>()
  const edgeMaterial = new LineBasicMaterial({
    color: digital ? '#76e9f2' : '#a6e3ea',
    transparent: true,
    opacity: digital ? 0.16 : 0.1,
    depthWrite: false,
  })
  const wireMaterial = new LineBasicMaterial({
    color: '#83bac9', transparent: true, opacity: 0.008, depthWrite: false,
  })
  // Collect before attaching overlays so traversal never visits newly added children.
  const meshes: Mesh[] = []
  root.traverse(object => {
    if ((object as Mesh).isMesh && !object.userData.skipArchitecturalEdges) meshes.push(object as Mesh)
  })
  for (const mesh of meshes) {
    let geometry = edges.get(mesh.geometry)
    if (!geometry) {
      geometry = new EdgesGeometry(mesh.geometry, 22)
      edges.set(mesh.geometry, geometry)
    }
    const outline = new LineSegments(geometry, edgeMaterial)
    outline.renderOrder = 3
    mesh.add(outline)
    if (wireframe) {
      let wire = wires.get(mesh.geometry)
      if (!wire) {
        wire = new WireframeGeometry(mesh.geometry)
        wires.set(mesh.geometry, wire)
      }
      const skin = new LineSegments(wire, wireMaterial)
      skin.renderOrder = 2
      mesh.add(skin)
    }
  }
  // Only allocate the optional material when it actually has a consumer.
  if (!wireframe) wireMaterial.dispose()
  if (!meshes.length) edgeMaterial.dispose()
}

/** Size the data field to the real footprint instead of using a fixed 20-unit grid. */
export function createModelStage(model: Group, dark: boolean) {
  const stage = new Group()
  const bounds: Box3 = model.userData.groundBounds ?? new Box3().setFromObject(model)
  const size = bounds.getSize(new Vector3())
  const center = bounds.getCenter(new Vector3())
  const span = Math.max(size.x, size.z, 1)
  stage.userData.fittingBounds = bounds.clone().expandByVector(new Vector3(span * 0.035, 0, span * 0.035))
  if (model.userData.presentation === 'smart-park' || model.userData.presentation === 'realistic-environment') return stage
  if (model.userData.presentation === 'matte-chiller-room') {
    const grid = new Group()
    grid.name = 'model-grid'
    const points: Vector3[] = []
    for (let x = Math.ceil(bounds.min.x); x < bounds.max.x; x++)
      points.push(new Vector3(x, .25, bounds.min.z), new Vector3(x, .25, bounds.max.z))
    for (let z = Math.ceil(bounds.min.z); z < bounds.max.z; z++)
      points.push(new Vector3(bounds.min.x, .25, z), new Vector3(bounds.max.x, .25, z))
    grid.add(new LineSegments(new BufferGeometry().setFromPoints(points), new LineBasicMaterial({
      color: '#8396a8', transparent: true, opacity: .15, depthWrite: false,
    })))
    stage.add(grid)
    return stage
  }
  const y = model.userData.groundBounds ? bounds.max.y + span * 0.001 : bounds.min.y - span * 0.001
  const minX = bounds.min.x, maxX = bounds.max.x
  const minZ = bounds.min.z, maxZ = bounds.max.z
  const line = (points: Vector3[], opacity: number) => new LineLoop(
    new BufferGeometry().setFromPoints(points),
    new LineBasicMaterial({ color: '#39c7d2', transparent: true, opacity, depthWrite: false }),
  )
  for (const [margin, opacity] of [[0.006, 0.32], [0.02, 0.13], [0.035, 0.06]] as const) {
    const m = span * margin, cut = span * 0.025
    stage.add(line([
      new Vector3(minX - m + cut, y, minZ - m), new Vector3(maxX + m - cut, y, minZ - m),
      new Vector3(maxX + m, y, minZ - m + cut), new Vector3(maxX + m, y, maxZ + m - cut),
      new Vector3(maxX + m - cut, y, maxZ + m), new Vector3(minX - m + cut, y, maxZ + m),
      new Vector3(minX - m, y, maxZ + m - cut), new Vector3(minX - m, y, minZ - m + cut),
    ], opacity))
  }
  const grid = new Group()
  grid.name = 'model-grid'
  const points: Vector3[] = []
  const margin = span * 0.12, step = span / 28
  for (let x = minX - margin; x <= maxX + margin; x += step)
    points.push(new Vector3(x, y, minZ - margin), new Vector3(x, y, maxZ + margin))
  for (let z = minZ - margin; z <= maxZ + margin; z += step)
    points.push(new Vector3(minX - margin, y, z), new Vector3(maxX + margin, y, z))
  grid.add(new LineSegments(new BufferGeometry().setFromPoints(points), new LineBasicMaterial({
    color: dark ? '#24798a' : '#267789', transparent: true, opacity: dark ? 0.18 : 0.24, depthWrite: false,
  })))
  const packetGeometry = new BoxGeometry(span * 0.006, span * 0.0008, span * 0.0018)
  const packetMaterial = new MeshBasicMaterial({ color: '#59e3ed', transparent: true, opacity: 0.75 })
  for (let index = 0; index < 24; index++) {
    const packet = new Mesh(packetGeometry, packetMaterial)
    const progress = ((index * 37) % 101) / 100
    if (index % 2 === 0)
      packet.position.set(minX + size.x * progress, y + 0.005, minZ - step * 1.5)
    else {
      packet.position.set(maxX + step * 1.5, y + 0.005, minZ + size.z * progress)
      packet.rotation.y = Math.PI / 2
    }
    grid.add(packet)
  }
  stage.add(grid)

  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 128
  const context = canvas.getContext('2d')!
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64)
  gradient.addColorStop(0, 'rgba(112,244,241,0.6)')
  gradient.addColorStop(0.4, 'rgba(62,190,232,0.2)')
  gradient.addColorStop(1, 'rgba(29,116,183,0)')
  context.fillStyle = gradient
  context.fillRect(0, 0, 128, 128)
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  stage.userData.ownedTextures = [texture]
  const glow = new Mesh(new PlaneGeometry(size.x * 1.15, size.z * 1.15), new MeshBasicMaterial({
    map: texture, color: '#27aeba', transparent: true, opacity: 0.22,
    depthWrite: false, blending: AdditiveBlending,
  }))
  glow.rotation.x = -Math.PI / 2
  glow.position.set(center.x, y + span * 0.0002, center.z)
  stage.add(glow)
  return stage
}
