import { test, expect } from '@playwright/test'
import {
  parseLegacyJson,
  normalizePointValues,
  normalizePoint,
  devicePoints,
  scaleValue,
  bindingPatch,
  parseBinding,
  running,
} from '../src/core/point-protocol'
import type { StudioPen } from '../src/core/types'

test('旧系统雪花 ID、设备物模型和转义字符串不会丢精度', () => {
  const raw =
    '{"id":1988479805572857858,"label":"文本123\\\\路径\\"引号1988479805572857858","value":12.5}'
  const parsed = parseLegacyJson(raw) as Record<string, unknown>
  expect(parsed.id).toBe('1988479805572857858')
  expect(parsed.value).toBe(12.5)
  expect(parsed.label).toBe('文本123\\路径"引号1988479805572857858')
  const points = devicePoints({
    deviceId: 'dev-1',
    deviceName: '冷机',
    thingModel: '{"properties":[{"pointId":1988479805572857858,"label":"温度","unit":"°C"}]}',
  })
  expect(points[0]).toMatchObject({
    id: '1988479805572857858',
    name: '温度',
    deviceId: 'dev-1',
    unit: '°C',
  })
  expect(
    normalizePoint({ id: '101', pointNum: '001', pointName: '阀门' }, { gatewayId: 'g1' }),
  ).toMatchObject({ id: '101', pointNum: '001', gatewayId: 'g1' })
})
test('MQTT 与 HTTP 当前值支持对象、数组及零值、false、空值', () => {
  expect({
    ...normalizePointValues({
      data: [
        { pointId: 'p1', pointValue: 0 },
        { pointId: 'p2', value: false },
        { id: 'p3', val: null },
      ],
    }),
  }).toEqual({ p1: 0, p2: false, p3: null })
  expect({
    ...normalizePointValues({ p1: { value: '0' }, p2: 42, p3: '关闭', p4: { unknown: 1 } }),
  }).toEqual({ p1: '0', p2: 42, p3: '关闭' })
  expect(running('0')).toBe(false)
  expect(running('1')).toBe(true)
  expect(running(null)).toBe(false)
})
test('读写标度、状态映射与导入校验保持有限值', () => {
  expect(scaleValue('27', '*', 10)).toBe(270)
  expect(scaleValue(27, '-', 10)).toBe(17)
  expect(() => scaleValue(1, '/', 0)).toThrow()
  const binding = parseBinding({
    pointId: '101',
    mode: 'value',
    suffix: ' °C',
    source: 'mqtt',
    access: 'readwrite',
    readSign: '/',
    readFactor: 10,
    writeSign: '*',
    writeFactor: 10,
    decimals: 1,
    script: 'alert(1)',
  })
  expect(binding).not.toHaveProperty('script')
  const pen = { name: 'text', binding } as StudioPen
  expect(bindingPatch(pen, 273)).toEqual({ text: '27.3 °C' })
  pen.binding = {
    ...binding,
    readSign: '',
    readFactor: undefined,
    mode: 'status',
    mappings: [{ operator: '>=', value: '80', text: '高温', color: '#cc0000' }],
  }
  expect(bindingPatch(pen, 90)).toEqual({ text: '高温', textColor: '#cc0000' })
  expect(
    bindingPatch({ ...pen, binding: { pointId: '1', mode: 'status', suffix: '' } }, '0').text,
  ).toBe('已停止')
})
