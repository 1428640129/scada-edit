interface Size { width: number; height: number }
interface Geometry extends Size { x: number; y: number; rotate?: number }
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value))
const finite = (value: number, fallback: number) => Number.isFinite(value) ? value : fallback

// A rotated component's outside corners, rather than its unrotated box, must
// stay on the page. Keep the angle and fit the component proportionally.
export function confineCanvasRect(rect: Geometry, page: Size): Geometry {
  let width = Math.max(1, finite(rect.width, 1)), height = Math.max(1, finite(rect.height, 1))
  const rotate = finite(rect.rotate ?? 0, 0)
  const angle = rotate % 360 * Math.PI / 180
  const cos = Math.abs(Math.cos(angle)), sin = Math.abs(Math.sin(angle))
  let halfWidth = (width * cos + height * sin) / 2
  let halfHeight = (width * sin + height * cos) / 2
  const scale = Math.min(1, page.width / (halfWidth * 2), page.height / (halfHeight * 2))
  width *= scale; height *= scale; halfWidth *= scale; halfHeight *= scale
  const centerX = clamp(finite(rect.x, 0) + finite(rect.width, 1) / 2, halfWidth, page.width - halfWidth)
  const centerY = clamp(finite(rect.y, 0) + finite(rect.height, 1) / 2, halfHeight, page.height - halfHeight)
  return { x: centerX - width / 2, y: centerY - height / 2, width, height, rotate }
}
