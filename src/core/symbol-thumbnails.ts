import type { ChartKind, WidgetKind } from './widgets'

type ShapeTag = 'path' | 'rect' | 'circle'
type Attributes = Record<string, string | number>
export interface ThumbnailShape {
  tag: ShapeTag
  attrs: Attributes
}
type Thumbnail = ThumbnailShape[]

const path = (d: string, attrs: Attributes = {}): ThumbnailShape => ({
  tag: 'path',
  attrs: { d, ...attrs },
})
const rect = (
  x: number,
  y: number,
  width: number,
  height: number,
  attrs: Attributes = {},
): ThumbnailShape => ({
  tag: 'rect',
  attrs: { x, y, width, height, rx: 1.5, ...attrs },
})
const circle = (cx: number, cy: number, r: number, attrs: Attributes = {}): ThumbnailShape => ({
  tag: 'circle',
  attrs: { cx, cy, r, ...attrs },
})
// Draw decorative numbers as geometry so they never become component label text.
const numerals = (value: string, x: number, y: number, size = 12): ThumbnailShape => {
  const segments: Record<string, number[]> = {
    a: [1, 0, 5, 0],
    b: [6, 1, 6, 4],
    c: [6, 6, 6, 9],
    d: [1, 10, 5, 10],
    e: [0, 6, 0, 9],
    f: [0, 1, 0, 4],
    g: [1, 5, 5, 5],
  }
  const digits: Record<string, string> = {
    '0': 'abcdef',
    '1': 'bc',
    '2': 'abged',
    '3': 'abgcd',
    '4': 'fgbc',
    '5': 'afgcd',
    '6': 'afgecd',
    '7': 'abc',
    '8': 'abcdefg',
    '9': 'abfgcd',
  }
  let offset = 0
  const parts: string[] = []
  for (const digit of value) {
    if (digit === '.') {
      parts.push('M' + offset + ' 10h0.1')
      offset += 3
    } else {
      for (const segment of digits[digit] ?? '') {
        const [x1, y1, x2, y2] = segments[segment]!
        parts.push('M' + (offset + x1!) + ' ' + y1 + 'L' + (offset + x2!) + ' ' + y2)
      }
      offset += 8
    }
  }
  return path(parts.join(''), {
    transform: 'translate(' + x + ' ' + (y - (size * 10) / 12) + ') scale(' + size / 12 + ')',
    'stroke-width': 1,
  })
}
const filled = (opacity = 0.2): Attributes => ({ fill: 'currentColor', 'fill-opacity': opacity })
const axes = path('M7 5V37H59', { opacity: 0.45 })
const field = rect(5, 12, 54, 22, { rx: 3 })
const chevron = path('M47 21L51 25L55 21')
const chart = (...shapes: ThumbnailShape[]): Thumbnail => [axes, ...shapes]
const scatterPoints = [
  [15, 31],
  [23, 21],
  [32, 27],
  [40, 14],
  [50, 19],
  [56, 8],
]
const rings = (rounded: boolean): Thumbnail => [
  circle(32, 22, 15, { opacity: 0.14, 'stroke-width': 7 }),
  ...[
    [0, 36, 0.85],
    [40, 28, 0.5],
    [72, 24, 0.28],
  ].map(([offset, length, opacity]) =>
    circle(32, 22, 15, {
      pathLength: 100,
      'stroke-width': 7,
      'stroke-dasharray': length + ' ' + (100 - length!),
      'stroke-dashoffset': -offset!,
      'stroke-linecap': rounded ? 'round' : 'butt',
      transform: 'rotate(-90 32 22)',
      opacity: opacity!,
    }),
  ),
]

// Each preset has its own geometry; thumbnails inherit the editor's light/dark colors.
export const chartThumbnails: Record<ChartKind, Thumbnail> = {
  'status-trend': chart(path('M12 30H24V10H40V30H56')),
  energy: chart(rect(14, 23, 8, 13, filled(0.5)), rect(30, 9, 8, 27, filled(0.5)), rect(46, 16, 8, 20, filled(0.5))),
  'energy-table': [rect(9, 6, 50, 32), path('M9 15H59M9 25H59M25 6V38M42 6V38')],
  line: chart(path('M12 29L22 18L33 25L44 12L56 7')),
  'smooth-line': chart(path('M12 29C17 29 16 10 24 10S31 32 40 29S47 7 56 7')),
  'multi-line': chart(
    path('M12 24L23 12L34 20L45 9L56 14'),
    path('M12 31L23 25L34 30L45 22L56 24', { opacity: 0.45 }),
  ),
  'step-line': chart(path('M12 30H22V20H33V26H44V9H56')),
  area: chart(path('M12 30C20 29 19 17 27 19S40 31 56 9V36H12Z', filled(0.18))),
  'stacked-area': chart(
    path('M12 26L24 15L37 21L47 13L56 6V36H12Z', filled(0.16)),
    path('M12 32L24 25L37 29L47 23L56 17V36H12Z', filled(0.3)),
  ),
  bar: chart(
    rect(14, 23, 8, 13, filled(0.5)),
    rect(30, 9, 8, 27, filled(0.5)),
    rect(46, 16, 8, 20, filled(0.5)),
  ),
  'grouped-bar': chart(
    ...[14, 30, 46].flatMap((x, i) => [
      rect(x, [23, 9, 17][i]!, 5, [13, 27, 19][i]!, filled(0.65)),
      rect(x + 6, [16, 18, 11][i]!, 5, [20, 18, 25][i]!, filled(0.16)),
    ]),
  ),
  'stacked-bar': chart(
    ...[14, 30, 46].flatMap((x, i) => [
      rect(x, [24, 20, 26][i]!, 8, [12, 16, 10][i]!, filled(0.55)),
      rect(x, [15, 7, 13][i]!, 8, [7, 11, 11][i]!, filled(0.15)),
    ]),
  ),
  'gradient-bar': chart(
    ...[14, 30, 46].map((x, i) =>
      rect(x, [23, 9, 16][i]!, 8, [13, 27, 20][i]!, { fill: 'gradient', stroke: 'none' }),
    ),
  ),
  'horizontal-bar': chart(
    rect(12, 7, 22, 6, filled(0.5)),
    rect(12, 17, 43, 6, filled(0.5)),
    rect(12, 27, 33, 6, filled(0.5)),
  ),
  'stacked-horizontal-bar': chart(
    ...[7, 17, 27].flatMap((y, i) => [
      rect(12, y, [17, 27, 12][i]!, 6, filled(0.55)),
      rect([31, 41, 26][i]!, y, [13, 15, 24][i]!, 6, filled(0.15)),
    ]),
  ),
  pie: [
    path('M34 4A17 17 0 0 1 51 21H34Z', filled(0.55)),
    path('M30 8A17 17 0 1 0 47 25H30Z', filled(0.16)),
  ],
  donut: rings(false),
  'rounded-donut': rings(true).map((shape, i) =>
    i === 0
      ? shape
      : {
          ...shape,
          attrs: { ...shape.attrs, 'stroke-dasharray': [0, 29, 21, 17][i] + ' 100' },
        },
  ),
  rose: [
    path('M32 22V3A19 19 0 0 1 51 22Z', filled(0.45)),
    path('M32 22H46A14 14 0 0 1 32 36Z', filled(0.2)),
    path('M32 22V39A17 17 0 0 1 15 22Z', filled(0.35)),
    path('M32 22H21A11 11 0 0 1 32 11Z', filled(0.12)),
  ],
  scatter: chart(
    ...scatterPoints.map(([x, y]) => circle(x!, y!, 2, { fill: 'currentColor', stroke: 'none' })),
  ),
  'effect-scatter': chart(
    ...[
      [20, 27],
      [37, 14],
      [52, 26],
    ].flatMap(([x, y]) => [
      circle(x!, y!, 6, { opacity: 0.25 }),
      circle(x!, y!, 3.5, { opacity: 0.5 }),
      circle(x!, y!, 1.8, { fill: 'currentColor', stroke: 'none' }),
    ]),
  ),
  radar: [
    path('M32 3L51 14V32L32 42L13 32V14Z', { opacity: 0.4 }),
    path('M32 12L42 18V28L32 34L22 28V18ZM32 3V42M13 14L51 32M13 32L51 14', { opacity: 0.25 }),
    path('M32 9L44 18L42 29L32 35L19 29L24 18Z', filled(0.25)),
  ],
  'round-radar': [
    circle(32, 22, 19, { opacity: 0.4 }),
    circle(32, 22, 10, { opacity: 0.25 }),
    path('M32 3V41M15 12L49 32M15 32L49 12', { opacity: 0.25 }),
    path('M32 7L43 16L46 30L32 34L23 27L20 15Z', filled(0.25)),
  ],
  gauge: [
    path('M16 35A20 20 0 1 1 48 35', { 'stroke-width': 3 }),
    path('M14 22H18M21 9L24 13M32 5V10M43 9L40 13M46 22H50', { opacity: 0.5 }),
    path('M32 27L42 16'),
    circle(32, 27, 2, filled(1)),
  ],
  'progress-gauge': [
    circle(32, 22, 17, { 'stroke-width': 5, opacity: 0.18 }),
    circle(32, 22, 17, {
      'stroke-width': 5,
      pathLength: 100,
      'stroke-dasharray': '68 100',
      transform: 'rotate(-90 32 22)',
    }),
    numerals('68', 24, 26, 12),
  ],
  graph: [
    path('M32 22L13 11M32 22L51 9M32 22L53 31M32 22L28 38M32 22L10 32M13 11L10 32M51 9L53 31', {
      opacity: 0.5,
    }),
    ...[
      [13, 11],
      [51, 9],
      [53, 31],
      [28, 38],
      [10, 32],
    ].map(([x, y]) => circle(x!, y!, 3, filled(0.4))),
    circle(32, 22, 5, filled(0.75)),
  ],
  sankey: [
    path('M9 11C21 11 20 20 31 20S43 7 55 7', { 'stroke-width': 7, opacity: 0.55 }),
    path('M9 32C22 32 20 23 31 23S42 34 55 34', { 'stroke-width': 9, opacity: 0.22 }),
    path('M31 23C42 23 43 20 55 20', { 'stroke-width': 4, opacity: 0.4 }),
    ...[
      [6, 6, 11],
      [6, 26, 12],
      [29, 15, 14],
      [53, 3, 9],
      [53, 16, 8],
      [53, 28, 12],
    ].map(([x, y, h]) => rect(x!, y!, 4, h!, filled(0.75))),
  ],
  heatmap: Array.from({ length: 20 }, (_, i) =>
    rect(9 + (i % 5) * 10, 5 + Math.floor(i / 5) * 9, 7, 6, {
      fill: 'currentColor',
      opacity: [
        0.15, 0.3, 0.55, 0.8, 0.4, 0.3, 0.55, 1, 0.6, 0.2, 0.15, 0.35, 0.7, 0.45, 0.25, 0.1, 0.2,
        0.4, 0.25, 0.1,
      ][i]!,
      stroke: 'none',
      rx: 1,
    }),
  ),
}

type ControlKind = Exclude<WidgetKind, 'chart' | 'model3d'>
export const controlThumbnails: Record<ControlKind, Thumbnail> = {
  menu: [rect(4, 8, 56, 27), rect(8, 13, 15, 17, filled(.2)), path('M28 17H37M28 24H37M44 17H54M44 24H54')],
  video: [
    rect(5, 5, 54, 32, { rx: 3 }),
    path('M28 14L40 21L28 28Z', filled(0.3)),
    path('M24 41H40M32 37V41'),
    circle(53, 10, 1.5, filled(0.8)),
  ],
  input: [field, path('M13 19V27M11 19H15M11 27H15M21 23H39', { opacity: 0.7 })],
  textarea: [
    rect(5, 5, 54, 34, { rx: 3 }),
    path('M12 13H45M12 20H50M12 27H32M49 34L54 29M54 35L56 33'),
  ],
  password: [field, ...[17, 26, 35, 44].map((x) => circle(x, 23, 2, filled(1)))],
  number: [field, numerals('12', 24, 27), path('M10 23H16M48 23H54M51 20V26')],
  select: [field, path('M13 23H34', { opacity: 0.5 }), chevron],
  multiselect: [
    field,
    rect(10, 18, 13, 10, filled(0.18)),
    rect(27, 18, 13, 10, filled(0.18)),
    path('M14 21L19 25M19 21L14 25M31 21L36 25M36 21L31 25'),
    chevron,
  ],
  radio: [
    circle(13, 13, 6),
    circle(13, 13, 2.5, filled(1)),
    circle(13, 32, 6),
    path('M26 13H53M26 32H46'),
  ],
  checkbox: [
    rect(7, 7, 12, 12, { rx: 2 }),
    path('M10 13L13 16L17 10'),
    rect(7, 26, 12, 12, { rx: 2 }),
    path('M26 13H53M26 32H46'),
  ],
  switch: [rect(9, 10, 46, 25, { rx: 12.5, ...filled(0.16) }), circle(42, 22.5, 8, filled(0.6))],
  slider: [
    path('M7 23H57', { opacity: 0.3, 'stroke-width': 4 }),
    path('M7 23H37', { 'stroke-width': 4 }),
    circle(38, 23, 5, { fill: 'var(--studio-card, #fff)' }),
  ],
  date: [
    rect(10, 7, 44, 32, { rx: 3 }),
    path('M10 16H54M21 4V11M43 4V11'),
    rect(18, 22, 8, 7, filled(0.5)),
    path('M32 24H37M43 24H47M20 33H24M32 33H37'),
  ],
  datetime: [
    rect(7, 7, 40, 32, { rx: 3 }),
    path('M7 16H47M17 4V11M37 4V11M14 23H24M14 31H22'),
    circle(45, 30, 12, { fill: 'var(--studio-card, #fff)' }),
    path('M45 23V30L50 33'),
  ],
  time: [
    rect(5, 9, 54, 28, { rx: 3 }),
    circle(44, 23, 9),
    path('M44 17V23L48 25M13 19H25M13 27H21'),
  ],
  color: [
    rect(7, 10, 50, 25, { rx: 3 }),
    rect(12, 15, 16, 15, filled(0.55)),
    path('M13 29L27 16M36 20H49M36 26H45'),
  ],
  button: [
    rect(9, 10, 46, 24, { rx: 5, ...filled(0.12) }),
    path('M20 22H38M35 31L35 22L44 28L39 29L38 35Z', { fill: 'var(--studio-card, #fff)' }),
  ],
  card: [
    rect(7, 5, 50, 34, { rx: 3 }),
    path('M7 15H57M14 10H27M14 23H47M14 30H36', { opacity: 0.7 }),
  ],
  tabs: [
    path('M7 15V7H23V15M26 15V9H41V15M44 15V9H57V15M7 15H57V39H7Z'),
    path('M11 15H20', { 'stroke-width': 3 }),
    path('M15 24H46M15 31H35', { opacity: 0.45 }),
  ],
  table: [
    rect(7, 5, 50, 34, { rx: 2 }),
    rect(8, 6, 48, 9, { stroke: 'none', ...filled(0.2) }),
    path('M7 15H57M7 23H57M7 31H57M23 15V39M41 15V39'),
  ],
  statistic: [
    rect(6, 4, 52, 36, { rx: 3 }),
    path('M13 11H26', { opacity: 0.4 }),
    numerals('72', 13, 29, 17),
    path('M36 29L42 22L47 25L52 17M47 17H52V22'),
  ],
  progress: [
    rect(6, 18, 52, 11, { rx: 5.5 }),
    rect(7, 19, 34, 9, { rx: 4.5, stroke: 'none', ...filled(0.6) }),
    path('M7 10H21M48 10H56', { opacity: 0.4 }),
  ],
  list: [
    ...[9, 22, 35].flatMap((y) => [rect(7, y - 3, 6, 6, filled(0.2)), path('M21 ' + y + 'H56')]),
  ],
}

const basicThumbnails: Record<string, Thumbnail> = {
  rectangle: [rect(8, 8, 48, 28, { rx: 3, ...filled(0.08) })],
  circle: [circle(32, 22, 17, filled(0.08))],
  diamond: [path('M32 3L54 22L32 41L10 22Z', filled(0.08))],
  text: [path('M15 11V5H49V11M32 5V39M24 39H40')],
  pump: [
    circle(32, 19, 14, filled(0.08)),
    path('M28 10L41 19L28 28ZM23 31L19 39H45L41 31M8 19H18M46 19H56'),
  ],
  valve: [path('M9 17L55 39V17L9 39ZM32 28V7M22 7H42', filled(0.12))],
  tank: [
    path('M17 10C17 2 47 2 47 10V34C47 42 17 42 17 34ZM17 10C17 18 47 18 47 10'),
    path('M17 26C22 30 42 30 47 26V34C47 42 17 42 17 34Z', { stroke: 'none', ...filled(0.25) }),
  ],
  status: [
    rect(7, 11, 50, 23, { rx: 11.5 }),
    circle(19, 22.5, 4, filled(0.6)),
    path('M30 20H46M30 26H41', { opacity: 0.7 }),
  ],
  value: [numerals('24.6', 5, 30, 22), circle(53, 13, 2), path('M58 21H54V30H59')],
}

export const symbolThumbnails: Record<string, Thumbnail> = {
  ...basicThumbnails,
  'process-water': [
    path('M6 14Q12 8 18 14T30 14T42 14T54 14M10 23Q16 17 22 23T34 23T46 23T58 23M6 32Q12 26 18 32T30 32T42 32T54 32'),
  ],
  ...Object.fromEntries(
    Object.entries(chartThumbnails).map(([key, shapes]) => ['chart-' + key, shapes]),
  ),
  ...Object.fromEntries(
    Object.entries(controlThumbnails).map(([key, shapes]) => ['widget-' + key, shapes]),
  ),
}
