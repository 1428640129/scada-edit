import { Box3, PerspectiveCamera, Vector3 } from 'three'

/** Fit every bounding-box corner in the perspective frustum, including depth and aspect ratio. */
export function fitModelCamera(
  camera: PerspectiveCamera,
  bounds: Box3,
  direction: Vector3,
  orbitSafe = false,
  padding = 1.12,
) {
  const box = bounds.isEmpty() ? new Box3(new Vector3(-.5, -.5, -.5), new Vector3(.5, .5, .5)) : bounds
  const center = box.getCenter(new Vector3())
  const back = direction.lengthSq() ? direction.clone().normalize() : new Vector3(0, 0, 1)
  camera.position.copy(center).add(back)
  camera.lookAt(center)
  camera.updateMatrixWorld(true)
  // Use the camera's actual basis, including Three.js's handling of a straight-down view.
  const right = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0)
  const up = new Vector3().setFromMatrixColumn(camera.matrixWorld, 1)
  back.setFromMatrixColumn(camera.matrixWorld, 2)
  const tanY = Math.tan(camera.getEffectiveFOV() * Math.PI / 360)
  const tanX = tanY * Math.max(.001, camera.aspect)
  let distance = .1
  for (const x of [box.min.x, box.max.x])
    for (const y of [box.min.y, box.max.y])
      for (const z of [box.min.z, box.max.z]) {
        const point = new Vector3(x, y, z).sub(center)
        distance = Math.max(distance, point.dot(back) + padding * Math.max(
          Math.abs(point.dot(right)) / tanX, Math.abs(point.dot(up)) / tanY,
        ))
      }
  const radius = Math.max(.01, box.getSize(new Vector3()).length() / 2)
  if (orbitSafe) {
    const halfFov = Math.atan(Math.min(tanX, tanY))
    distance = Math.max(distance, padding * radius / Math.sin(halfFov))
  }
  camera.position.copy(center).addScaledVector(back, distance)
  camera.near = Math.max(.001, radius / 1000)
  // Cover both the fitted model and the full permitted zoom-out range.
  camera.far = Math.max(10, distance * 3 + radius * 2)
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld(true)
  return distance
}
