import { Box3, PerspectiveCamera, Vector3 } from 'three'

/** Fit bounding corners (or individual mesh bounds) in the perspective frustum. */
export function fitModelCamera(
  camera: PerspectiveCamera,
  bounds: Box3,
  direction: Vector3,
  orbitSafe = false,
  padding = 1.12,
  points?: Vector3[],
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
  const corners = points ?? [box.min.x, box.max.x].flatMap(x =>
    [box.min.y, box.max.y].flatMap(y => [box.min.z, box.max.z].map(z => new Vector3(x, y, z))))
  const fitDistance = () => {
    let result = .1
    for (const corner of corners) {
      const point = corner.clone().sub(center)
      result = Math.max(result, point.dot(back) + padding * Math.max(
        Math.abs(point.dot(right)) / tanX, Math.abs(point.dot(up)) / tanY,
      ))
    }
    return result
  }
  let distance = fitDistance()
  // A campus has tall buildings on a flat site. Center its projected silhouette, including
  // perspective depth, rather than centering the unused upper corners of the whole-site box.
  if (points?.length && !orbitSafe) {
    for (let iteration = 0; iteration < 3; iteration++) {
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
      for (const corner of corners) {
        const point = corner.clone().sub(center)
        const depth = Math.max(.001, distance - point.dot(back))
        const x = point.dot(right) / (depth * tanX), y = point.dot(up) / (depth * tanY)
        minX = Math.min(minX, x); maxX = Math.max(maxX, x)
        minY = Math.min(minY, y); maxY = Math.max(maxY, y)
      }
      center.addScaledVector(right, (minX + maxX) * .5 * distance * tanX)
      center.addScaledVector(up, (minY + maxY) * .5 * distance * tanY)
      distance = fitDistance()
    }
  }
  const radius = Math.max(.01, box.getSize(new Vector3()).length() / 2)
  if (orbitSafe) {
    const halfFov = Math.atan(Math.min(tanX, tanY))
    distance = Math.max(distance, padding * radius / Math.sin(halfFov))
  }
  camera.position.copy(center).addScaledVector(back, distance)
  camera.lookAt(center)
  camera.near = Math.max(.001, radius / 1000)
  // Cover both the fitted model and the full permitted zoom-out range.
  camera.far = Math.max(10, distance * 3 + radius * 2)
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld(true)
  return distance
}
