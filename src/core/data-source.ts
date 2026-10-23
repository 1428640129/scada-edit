import type { DataPoint, DataSourceAdapter } from './types'

export const mockPoints: DataPoint[] = [
  { id: 'water.temperature', name: '供水温度', value: 24.6, unit: '°C' },
  { id: 'water.pressure', name: '管道压力', value: 0.32, unit: 'MPa' },
  { id: 'water.flow', name: '瞬时流量', value: 128.5, unit: 'm³/h' },
  { id: 'pump.running', name: '设备运行状态', value: true, unit: '' },
]

// 后续的 HTTP / WebSocket / MQTT 适配器实现相同的订阅接口。
export const mockDataSource: DataSourceAdapter = {
  subscribe(listener) {
    let tick = 0
    const publish = () => {
      tick++
      listener(
        mockPoints.map((point, index) => ({
          ...point,
          value:
            typeof point.value === 'boolean'
              ? point.value
              : Number(
                  (
                    Number(point.value) +
                    Math.sin(tick / 3 + index) * (index === 1 ? 0.02 : 1.8)
                  ).toFixed(index === 1 ? 2 : 1),
                ),
        })),
      )
    }
    publish()
    const timer = window.setInterval(publish, 1500)
    return () => window.clearInterval(timer)
  },
}
