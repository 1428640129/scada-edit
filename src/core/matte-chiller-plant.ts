import {
  AnimationClip, Box3, BoxGeometry, BufferGeometry, CurvePath, CylinderGeometry, DataTexture, LinearFilter, LinearMipmapLinearFilter,
  DoubleSide, ExtrudeGeometry, Group, InstancedMesh, LineCurve3, Matrix4, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, QuadraticBezierCurve3, Quaternion, QuaternionKeyframeTrack,
  RepeatWrapping, RGBAFormat, Shape, SphereGeometry, TorusGeometry, TubeGeometry, Vector3,
} from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import type { ChillerPart } from './model-catalog'

interface PlantMotion {
  rotors: Group[]
  blue: DataTexture
  teal: DataTexture
  overlays: MeshStandardMaterial[]
  velocity: number
}
const motions = new WeakMap<Group, PlantMotion>()
const up = new Vector3(0, 1, 0)
type Point = [number, number, number]

/** Real, individually named meshes. No photograph or billboard is used in this model. */
export function createMatteChillerPlant(selectedPart: ChillerPart = 'plant') {
  const root = new Group()
  root.name = 'Matte_Chiller_Plant'
  root.userData.presentation = 'matte-chiller-room'
  const textures: DataTexture[] = []
  const geometry = new Map<string, BufferGeometry>()
  function cached(key: string, build: () => BufferGeometry) {
    if (!geometry.has(key)) geometry.set(key, build())
    return geometry.get(key)!
  }
  // Small, repeatable micro-grain keeps painted steel and concrete from looking like plastic.
  const grainData = new Uint8Array(64 * 64 * 4)
  let seed = 1729
  for (let i = 0; i < grainData.length; i += 4) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const n = 165 + (seed % 70)
    grainData.set([n, n, n, 255], i)
  }
  const grain = new DataTexture(grainData, 64, 64, RGBAFormat)
  grain.wrapS = grain.wrapT = RepeatWrapping
  grain.repeat.set(10, 10)
  grain.magFilter = LinearFilter; grain.minFilter = LinearMipmapLinearFilter
  grain.generateMipmaps = true; grain.anisotropy = 4
  grain.needsUpdate = true
  textures.push(grain)
  const material = (color: string, metalness = .12, roughness = .76) => new MeshStandardMaterial({
    color, metalness, roughness, bumpMap: grain, bumpScale: .006,
  })
  const m = {
    white: material('#d3d7dc'), steel: material('#a3abb3', .45, .52),
    blue: material('#315887', .19, .74), teal: material('#6a9590', .14, .78),
    dark: material('#37424b', .25, .68), blade: material('#414c56', .36, .57),
    louvre: material('#717c85', .2, .82),
    concrete: material('#bfc4ca', .02, .92), wall: material('#d9dbde', .02, .86),
    trim: material('#7289a1', .15, .71), walk: material('#819ebc', .02, .9),
  }
  function part(parent: Group, name: string, geo: BufferGeometry, mat: MeshStandardMaterial, p: Point) {
    const mesh = new Mesh(geo, mat)
    mesh.name = name
    mesh.position.set(...p)
    mesh.castShadow = mesh.receiveShadow = true
    parent.add(mesh)
    return mesh
  }
  function box(parent: Group, name: string, p: Point, size: Point, mat = m.white, radius = .035) {
    return part(parent, name, cached(`b:${size}:${radius}`, () => radius
      ? new RoundedBoxGeometry(...size, 2, Math.min(radius, Math.min(...size) / 3))
      : new BoxGeometry(...size)), mat, p)
  }
  function cylinder(parent: Group, name: string, a: Point, b: Point, r: number, mat = m.steel, r2 = r) {
    const start = new Vector3(...a), end = new Vector3(...b), vector = end.clone().sub(start)
    const mesh = part(parent, name, cached(`c:${r}:${r2}:${vector.length().toFixed(4)}`, () =>
      new CylinderGeometry(r2, r, vector.length(), 24)), mat, start.add(end).multiplyScalar(.5).toArray() as Point)
    mesh.quaternion.setFromUnitVectors(up, vector.normalize())
    return mesh
  }
  function ring(parent: Group, name: string, p: Point, radius: number, tube: number, mat = m.steel, axis: 'x' | 'y' | 'z' = 'y') {
    const mesh = part(parent, name, cached(`t:${radius}:${tube}`, () => new TorusGeometry(radius, tube, 8, 48)), mat, p)
    if (axis === 'y') mesh.rotation.x = -Math.PI / 2
    if (axis === 'x') mesh.rotation.y = Math.PI / 2
    return mesh
  }
  function group(name: string, p: Point, parent = root) {
    const g = new Group(); g.name = name; g.position.set(...p); parent.add(g); return g
  }
  // A neutral, broad ambient occlusion footprint adds the soft contact shadow of a studio render.
  const shadowData = new Uint8Array(64 * 64 * 4)
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const d = Math.pow(Math.abs((x - 31.5) / 31.5), 4) + Math.pow(Math.abs((y - 31.5) / 31.5), 4)
    shadowData.set([40, 47, 57, Math.round(Math.pow(Math.max(0, 1 - d), 2) * 65)], (y * 64 + x) * 4)
  }
  const shadowTexture = new DataTexture(shadowData, 64, 64, RGBAFormat)
  shadowTexture.needsUpdate = true; textures.push(shadowTexture)
  const shadowMaterial = new MeshBasicMaterial({ map: shadowTexture, transparent: true, depthWrite: false })
  function contact(parent: Group, x: number, z: number, width: number, depth: number) {
    const shadow = new Mesh(cached(`shadow:${width}:${depth}`, () => new PlaneGeometry(width, depth)), shadowMaterial)
    shadow.name = 'Soft_contact_shadow'; shadow.rotation.x = -Math.PI / 2
    shadow.position.set(x, .252, z); parent.add(shadow)
  }
  function slats(parent: Group, name: string, p: Point, width: number, height: number, count: number, mat = m.steel) {
    const g = cached(`slat:${width}:${height}:${count}`, () => new BoxGeometry(width, height / count * .32, .025))
    const mesh = new InstancedMesh(g, mat, count)
    mesh.name = name
    const matrix = new Matrix4()
    for (let i = 0; i < count; i++) mesh.setMatrixAt(i, matrix.makeTranslation(p[0], p[1] - height / 2 + (i + .5) * height / count, p[2]))
    mesh.castShadow = mesh.receiveShadow = true
    parent.add(mesh)
  }
  function flowMap() {
    const data = new Uint8Array(256 * 16 * 4)
    for (let y = 0; y < 16; y++) for (let x = 0; x < 256; x++) {
      const pulse = Math.pow((1 + Math.cos((x / 256) * Math.PI * 2)) / 2, 9)
      data.set([220, 235, 240, Math.round(pulse * 85)], (y * 256 + x) * 4)
    }
    const t = new DataTexture(data, 256, 16, RGBAFormat)
    t.wrapS = t.wrapT = RepeatWrapping; t.needsUpdate = true
    t.magFilter = t.minFilter = LinearFilter
    textures.push(t); return t
  }
  const motion: PlantMotion = { rotors: [], blue: flowMap(), teal: flowMap(), overlays: [], velocity: 0 }
  function pipe(parent: Group, name: string, points: Point[], mat: MeshStandardMaterial, radius = .145, fluid = true) {
    const curve = new CurvePath<Vector3>()
    let cursor = new Vector3(...points[0]!)
    for (let i = 1; i < points.length - 1; i++) {
      const corner = new Vector3(...points[i]!), before = new Vector3(...points[i - 1]!), after = new Vector3(...points[i + 1]!)
      const bend = Math.min(.32, corner.distanceTo(before) * .35, corner.distanceTo(after) * .35)
      const entry = corner.clone().add(before.sub(corner).normalize().multiplyScalar(bend))
      const exit = corner.clone().add(after.sub(corner).normalize().multiplyScalar(bend))
      curve.add(new LineCurve3(cursor, entry)); curve.add(new QuadraticBezierCurve3(entry, corner, exit)); cursor = exit
    }
    curve.add(new LineCurve3(cursor, new Vector3(...points.at(-1)!)))
    const segments = Math.max(24, Math.ceil(curve.getLength() * 12))
    part(parent, name, new TubeGeometry(curve, segments, radius, 12, false), mat, [0, 0, 0])
    if (fluid) {
      const geo = new TubeGeometry(curve, segments, radius * 1.008, 12, false)
      const uv = geo.getAttribute('uv')
      for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * curve.getLength() / 1.7)
      const overlay = new MeshStandardMaterial({ color: '#c5dce8', map: mat === m.teal ? motion.teal : motion.blue,
        transparent: true, opacity: 0, depthWrite: false, roughness: .74, polygonOffset: true, polygonOffsetFactor: -1 })
      const mesh = part(parent, `${name}_Water`, geo, overlay, [0, 0, 0]); mesh.castShadow = false
      motion.overlays.push(overlay)
    }
  }
  function flange(parent: Group, p: Point, axis: 'x' | 'z' = 'x') {
    ring(parent, 'Steel_flange', p, .175, .035, m.steel, axis)
  }
  function gauge(parent: Group, p: Point) {
    cylinder(parent, 'Gauge_stem', [p[0], p[1] - .28, p[2]], p, .024)
    cylinder(parent, 'Gauge_case', [p[0], p[1], p[2] - .045], [p[0], p[1], p[2] + .045], .12)
    const face = cylinder(parent, 'Gauge_face', [p[0], p[1], p[2] + .046], [p[0], p[1], p[2] + .051], .101, m.white)
    face.castShadow = false
    const needle = box(parent, 'Gauge_needle', [p[0] - .021, p[1] + .025, p[2] + .056], [.013, .11, .009], m.dark, 0)
    needle.rotation.z = -.6
  }
  function valve(parent: Group, p: Point) {
    cylinder(parent, 'Valve_body', [p[0] - .18, p[1], p[2]], [p[0] + .18, p[1], p[2]], .21, m.blue)
    cylinder(parent, 'Valve_spindle', p, [p[0], p[1] + .38, p[2]], .033)
    ring(parent, 'Handwheel', [p[0], p[1] + .4, p[2]], .17, .018, m.blue)
    for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 2)
      cylinder(parent, 'Wheel_spoke', [p[0], p[1] + .4, p[2]], [p[0] + Math.cos(angle) * .17, p[1] + .4, p[2] + Math.sin(angle) * .17], .012, m.blue)
  }

  const room = group('Room', [0, 0, 0])
  box(room, 'Concrete_floor', [0, .06, 0], [15.4, .36, 14.2], m.concrete, .16)
  contact(room, 0, 0, 15.2, 14)
  box(room, 'Rear_wall', [0, 2.18, -6.92], [15.15, 4, .18], m.wall)
  box(room, 'Rear_blue_coping', [0, 4.23, -6.92], [15.25, .17, .26], m.trim)
  box(room, 'Left_wall', [-7.55, 1.42, -.6], [.18, 2.5, 12.5], m.wall)
  box(room, 'Left_blue_coping', [-7.55, 2.72, -.6], [.26, .14, 12.6], m.trim)
  box(room, 'Right_parapet', [7.55, .68, 0], [.18, 1, 14], m.wall)
  box(room, 'Right_blue_coping', [7.55, 1.22, 0], [.26, .12, 14], m.trim)
  box(room, 'Front_wall_left', [-6.85, .65, 6.92], [1.35, .94, .18], m.wall)
  box(room, 'Front_wall_right', [1.45, .65, 6.92], [12.1, .94, .18], m.wall)
  const glass = new MeshStandardMaterial({ color: '#c5dce3', transparent: true, opacity: .24, roughness: .22, metalness: .12, side: DoubleSide })
  box(room, 'Entrance_glass', [-5.25, .67, 6.94], [1.8, .95, .035], glass, 0)
  for (const x of [-6.18, -4.32]) box(room, 'Entrance_post', [x, .79, 6.92], [.16, 1.22, .28], m.white)
  // A closed floor stripe follows the maintenance aisle without competing with the machinery.
  pipe(room, 'Maintenance_aisle', [[-4.65, .253, -5.9], [-4.65, .253, 5.6], [3.3, .253, 5.6]], m.walk, .17, false)
  const aisle = room.getObjectByName('Maintenance_aisle') as Mesh
  const aisleVertices = aisle.geometry.getAttribute('position')
  for (let i = 0; i < aisleVertices.count; i++) aisleVertices.setY(i, .253 + (aisleVertices.getY(i) - .253) * .02)
  aisle.geometry.computeVertexNormals()
  // Shallow floor joints, deliberately low contrast.
  for (const x of [-5, -2.5, 0, 2.5, 5]) box(room, 'Floor_joint', [x, .244, 0], [.008, .002, 13.7], m.steel, 0)

  const bladeShape = new Shape()
  bladeShape.moveTo(.07, -.04)
  bladeShape.bezierCurveTo(.2, -.11, .45, -.22, .52, -.04)
  bladeShape.bezierCurveTo(.57, .09, .44, .24, .36, .28)
  bladeShape.bezierCurveTo(.29, .15, .18, .11, .07, .07)
  bladeShape.closePath()
  const bladeGeometry = new ExtrudeGeometry(bladeShape, { depth: .018, bevelEnabled: true, bevelSize: .008, bevelThickness: .006, bevelSegments: 1, steps: 1, curveSegments: 10 })
  bladeGeometry.rotateX(-Math.PI / 2)
  bladeGeometry.scale(.91, 1, .91)
  const vertices = bladeGeometry.getAttribute('position')
  for (let i = 0; i < vertices.count; i++) vertices.setY(i, vertices.getY(i) + vertices.getZ(i) * .22)
  bladeGeometry.computeVertexNormals()
  const chillers = group('Chillers', [0, 0, 0])
  for (let index = 0; index < 3; index++) {
    const chiller = group(`Chiller_${index + 1}`, [-1.72, 0, -3.5 + index * 3.5], chillers)
    contact(chiller, 0, 0, 5.25, 3.2)
    box(chiller, 'Concrete_plinth', [0, .37, 0], [4.7, .24, 2.73], m.concrete, .1)
    for (const x of [-1.65, 1.65]) for (const z of [-.85, .85]) {
      box(chiller, 'Isolation_foot', [x, .56, z], [.22, .16, .25], m.dark)
      box(chiller, 'Support_leg', [x, .73, z], [.16, .23, .16], m.steel)
    }
    for (const z of [-.91, .91]) box(chiller, 'Steel_skid', [0, .68, z], [4.28, .11, .16], m.steel)
    box(chiller, 'Chassis', [0, 1.75, 0], [4.3, 1.97, 2.3], m.white, .065)
    box(chiller, 'Blue_end_panel', [2.163, 1.74, 0], [.045, 1.82, 2.12], m.blue)
    for (const z of [-1.16, 1.16]) {
      box(chiller, 'Condenser_dark_core', [-.37, 1.76, z], [3.28, 1.65, .028], m.dark)
      slats(chiller, 'Aluminium_louvres', [-.37, 1.76, z + Math.sign(z) * .023], 3.22, 1.59, 55, m.louvre)
      for (const x of [-1.98, -.88, .22, 1.27]) box(chiller, 'Louvre_divider', [x, 1.76, z + Math.sign(z) * .045], [.032, 1.66, .045], m.white, 0)
      box(chiller, 'Service_door', [1.69, 1.73, z + Math.sign(z) * .025], [.66, 1.71, .035], m.white)
      box(chiller, 'Door_handle', [1.95, 1.77, z + Math.sign(z) * .055], [.025, .2, .035], m.dark)
    }
    box(chiller, 'Top_panel', [0, 2.76, 0], [4.37, .12, 2.36], m.white)
    for (let f = 0; f < 3; f++) {
      const x = -1.38 + f * 1.37
      cylinder(chiller, 'Fan_well', [x, 2.805, 0], [x, 2.88, 0], .589, m.dark)
      ring(chiller, 'Fan_steel_rim', [x, 2.94, 0], .585, .035)
      const rotor = group(`Rotor_${index + 1}_${f + 1}`, [x, 2.96, 0], chiller)
      for (let b = 0; b < 7; b++) {
        const blade = part(rotor, 'Swept_blade', bladeGeometry, m.blade, [0, 0, 0]); blade.rotation.y = b * Math.PI * 2 / 7
      }
      cylinder(rotor, 'Fan_hub', [0, -.012, 0], [0, .08, 0], .104, m.steel)
      motion.rotors.push(rotor)
      // Fixed wire guard remains stationary while the seven blades rotate below it.
      for (const r of [.23, .38, .52]) ring(chiller, 'Fan_guard_ring', [x, 3.05, 0], r, .0055, m.steel)
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 3)
        cylinder(chiller, 'Fan_guard_spoke', [x, 3.05, 0], [x + Math.cos(a) * .56, 3.05, Math.sin(a) * .56], .005, m.steel)
    }
    const z = chiller.position.z
    pipe(root, `Chiller_${index + 1}_Supply`, [[.44, 1.18, z + .65], [1.45, 1.18, z + .65], [1.8, 1.18, z + .3]], m.blue)
    pipe(root, `Chiller_${index + 1}_Return`, [[.44, .88, z - .48], [1.05, .88, z - .48], [1.05, .73, z - .8], [2.7, .73, z - .8]], m.teal, .125)
    flange(root, [.65, 1.18, z + .65]); flange(root, [.65, .88, z - .48])
  }
  pipe(root, 'Blue_supply_header', [[1.8, 1.18, 6.05], [1.8, 1.18, -5.6], [1.8, 3.9, -5.6], [-4.85, 3.9, -5.6], [-4.85, 1.3, -5.6]], m.blue, .19)
  pipe(root, 'Teal_return_header', [[2.7, .73, 6.05], [2.7, .73, -6.05], [2.7, 3.4, -6.05], [-4.85, 3.4, -6.05], [-4.85, 1.3, -6.05]], m.teal, .16)
  for (const z of [-4.7, -1.8, 1.6, 4.7]) {
    box(root, 'Header_floor_support', [2.25, .42, z], [1.45, .13, .26], m.concrete)
    cylinder(root, 'Supply_support', [1.8, .48, z], [1.8, .98, z], .035)
    ring(root, 'Supply_clamp', [1.8, 1.18, z], .202, .026, m.steel, 'z')
    ring(root, 'Return_clamp', [2.7, .73, z], .173, .023, m.steel, 'z')
  }
  for (const x of [-3.6, -1, 1.5]) {
    cylinder(root, 'Rear_pipe_support', [x, .25, -5.65], [x, 4.12, -5.65], .038)
    ring(root, 'Rear_header_clamp', [x, 3.9, -5.6], .202, .026, m.steel, 'x')
    box(root, 'Support_footplate', [x, .29, -5.65], [.28, .07, .32], m.steel)
  }
  const pumps = group('Circulation_pumps', [0, 0, 0])
  for (let i = 0; i < 3; i++) {
    const z = -2.3 + i * 3.15
    const pump = group(`Pump_${i + 1}`, [0, 0, z], pumps)
    contact(pump, 5, 0, 3.6, 1.95)
    box(pump, 'Pump_plinth', [5.0, .38, 0], [3.05, .26, 1.49], m.concrete, .08)
    box(pump, 'Pump_skid', [5, .58, 0], [2.67, .12, 1.1], m.steel)
    cylinder(pump, 'Silver_volute', [4.12, 1.03, 0], [4.52, 1.03, 0], .43)
    cylinder(pump, 'Motor_coupling', [4.5, 1.03, 0], [4.89, 1.03, 0], .16, m.dark)
    cylinder(pump, 'Blue_motor', [4.9, 1.03, 0], [6.12, 1.03, 0], .34, m.blue)
    for (let f = 0; f < 12; f++) ring(pump, 'Motor_cooling_fin', [4.94 + f * .09, 1.03, 0], .338, .019, m.blue, 'x')
    cylinder(pump, 'Motor_end_cap', [6.1, 1.03, 0], [6.24, 1.03, 0], .36, m.blue)
    box(pump, 'Terminal_box', [5.44, 1.43, 0], [.46, .22, .42], m.blue)
    for (const x of [4.3, 5.2, 5.9]) box(pump, 'Pump_foot', [x, .74, 0], [.2, .22, .7], m.blue)
    pipe(root, `Pump_${i + 1}_Inlet`, [[2.7, .73, z + .52], [3.55, .73, z + .52], [3.55, 1.03, z], [4.13, 1.03, z]], m.teal, .125)
    pipe(root, `Pump_${i + 1}_Outlet`, [[4.33, 1.05, z], [4.33, 1.9, z], [3.45, 1.9, z], [3.45, 1.18, z - .55], [1.8, 1.18, z - .55]], m.blue, .14)
    valve(root, [3.8, 1.9, z]); gauge(root, [4.33, 2.47, z]); flange(root, [3.92, 1.03, z])
  }
  const vessel = group('Expansion_vessel', [-5.88, 0, -4.82])
  contact(vessel, 0, 0, 1.6, 1.6)
  for (const x of [-.42, .42]) for (const z of [-.36, .36]) cylinder(vessel, 'Vessel_leg', [x, .26, z], [x, .67, z], .045)
  cylinder(vessel, 'Vessel_shell', [0, .82, 0], [0, 2.8, 0], .59, m.steel)
  const cap = cached('vessel-cap', () => new SphereGeometry(.59, 32, 16))
  for (const y of [.82, 2.8]) { const s = part(vessel, 'Dished_end', cap, m.steel, [0, y, 0]); s.scale.y = .48 }
  ring(vessel, 'Vessel_seam', [0, .89, 0], .592, .014)
  pipe(root, 'Vessel_connection', [[-5.88, 3.13, -4.82], [-5.88, 3.5, -4.82], [-4.85, 3.5, -4.82], [-4.85, 1.3, -5.6]], m.steel, .075, false)
  const exchanger = group('Plate_heat_exchanger', [-5.7, 0, -.85])
  contact(exchanger, 0, 0, 1.9, 2.3)
  box(exchanger, 'Exchanger_plinth', [0, .35, 0], [1.5, .21, 1.9], m.concrete)
  box(exchanger, 'Steel_plate_stack', [0, 1.18, 0], [.81, 1.3, .8], m.steel)
  for (const z of [-.53, .53]) box(exchanger, 'Blue_end_frame', [0, 1.18, z], [1, 1.47, .16], m.blue)
  for (const x of [-.46, .46]) for (const y of [.6, 1.85]) cylinder(exchanger, 'Tie_rod', [x, y, -.7], [x, y, .7], .033)
  for (let i = 0; i < 18; i++) box(exchanger, 'Plate_edge', [0, 1.18, -.38 + i * .044], [.85, 1.3, .009], m.dark, 0)
  pipe(root, 'Exchanger_high_connection', [[-5.7, 1.65, -.22], [-5.7, 2.22, -.22], [-4.85, 2.22, -.22], [-4.85, 1.3, -5.6]], m.blue, .09)
  gauge(root, [-5.7, 2.65, -.22])
  const cabinets = group('Control_cabinets', [5.2, 0, -5.55])
  contact(cabinets, 0, 0, 4, 1.9)
  box(cabinets, 'Cabinet_plinth', [0, .36, 0], [3.5, .22, 1.35], m.concrete)
  for (let i = 0; i < 3; i++) {
    const x = -1.12 + i * 1.12
    box(cabinets, `Cabinet_${i + 1}`, [x, 1.75, 0], [1.09, 2.6, 1.05], m.white)
    box(cabinets, 'Cabinet_door', [x, 1.77, .546], [1.02, 2.48, .035], m.white)
    box(cabinets, 'Cabinet_handle', [x + .33, 1.84, .58], [.03, .22, .04], m.dark)
    box(cabinets, 'Vent_recess', [x, .79, .57], [.76, .39, .015], m.dark, 0)
    slats(cabinets, 'Cabinet_vents', [x, .79, .59], .75, .37, 10, m.steel)
  }
  if (selectedPart !== 'plant') {
    const names = { chiller: 'Chiller_1', pump: 'Pump_1', tank: 'Expansion_vessel', exchanger: 'Plate_heat_exchanger', cabinet: 'Control_cabinets' }
    const source = root.getObjectByName(names[selectedPart])!
    const keepGeometry = new Set<BufferGeometry>(), keepMaterials = new Set()
    const keepObjects = new Set()
    source.traverse(object => {
      keepObjects.add(object)
      if (object instanceof Mesh) {
        keepGeometry.add(object.geometry)
        const materials = Array.isArray(object.material) ? object.material : [object.material]
        materials.forEach(mat => keepMaterials.add(mat))
      }
    })
    const discardedGeometry = new Set<BufferGeometry>(), discardedMaterials = new Set<MeshStandardMaterial | MeshBasicMaterial>()
    root.traverse(object => {
      if (!(object instanceof Mesh)) return
      if (!keepGeometry.has(object.geometry)) discardedGeometry.add(object.geometry)
      const materials = Array.isArray(object.material) ? object.material : [object.material]
      materials.forEach(mat => { if (!keepMaterials.has(mat)) discardedMaterials.add(mat as MeshStandardMaterial) })
    })
    discardedGeometry.forEach(g => g.dispose()); discardedMaterials.forEach(mat => mat.dispose())
    motion.rotors = motion.rotors.filter(rotor => keepObjects.has(rotor))
    motion.overlays = motion.overlays.filter(mat => keepMaterials.has(mat))
    root.clear(); root.add(source); source.position.set(0, 0, 0)
    root.updateMatrixWorld(true)
    const center = new Box3().setFromObject(source).getCenter(new Vector3())
    source.position.x -= center.x; source.position.z -= center.z
    root.name = `Matte_${selectedPart}`
  }
  root.userData.animated = !!(motion.rotors.length || motion.overlays.length)
  root.userData.ownedTextures = textures
  motions.set(root, motion)
  root.updateMatrixWorld(true)
  return root
}

/** Simulation advances independently of camera auto-rotation. Speed eases on start and stop. */
export function updateMatteChillerPlant(root: Group, delta: number, running: boolean, speed = 1, reverse = false) {
  const motion = motions.get(root)
  if (!motion) return false
  const target = running ? Math.max(.1, Math.min(3, speed)) : 0
  const dt = Math.max(0, Math.min(delta, .05))
  const step = dt / 1.6 * Math.max(1, speed)
  motion.velocity += Math.sign(target - motion.velocity) * Math.min(Math.abs(target - motion.velocity), step)
  const movement = dt * motion.velocity
  motion.rotors.forEach(rotor => { rotor.rotation.y = (rotor.rotation.y + movement * 6) % (Math.PI * 2) })
  const flowDirection = reverse ? -1 : 1
  motion.blue.offset.x = (motion.blue.offset.x - movement * .3 * flowDirection) % 1
  motion.teal.offset.x = (motion.teal.offset.x + movement * .3 * flowDirection) % 1
  motion.overlays.forEach(mat => { mat.opacity = Math.min(1, motion.velocity) * .68 })
  return motion.velocity > .0001
}

/** Export keeps every named part separate and includes the nine rotor animation channels. */
export function resetMatteChillerMotion(root: Group) {
  const motion=motions.get(root)
  if(motion){motion.velocity=0;motion.overlays.forEach(material=>{material.opacity=0})}
}

export async function exportMatteChillerPlant(root: Group) {
  const { GLTFExporter } = await import('three/addons/exporters/GLTFExporter.js')
  // Texture objects are runtime resources, not serializable glTF extras.
  const owned = root.userData.ownedTextures
  delete root.userData.ownedTextures
  let copy: Group
  try { copy = root.clone(true) } finally { root.userData.ownedTextures = owned }
  const tracks: QuaternionKeyframeTrack[] = []
  copy.traverse(object => {
    object.userData = {}
    if (!object.name.startsWith('Rotor_')) return
    object.rotation.set(0, 0, 0)
    const values: number[] = []
    for (let i = 0; i <= 4; i++) values.push(...new Quaternion().setFromAxisAngle(up, i * Math.PI / 2).toArray())
    tracks.push(new QuaternionKeyframeTrack(`${object.name}.quaternion`, [0, .4, .8, 1.2, 1.6], values))
  })
  const clip = new AnimationClip('Fans_running', 1.6, tracks)
  return await new GLTFExporter().parseAsync(copy, { binary: true, animations: tracks.length ? [clip] : [], onlyVisible: true }) as ArrayBuffer
}
