import { ref, watch, type Ref } from 'vue'
import type { WidgetConfig } from './widgets'
import { parseChartSource, chartConfigured } from './chart-source'
import { queryChart, type BackendChartData } from './chart-api'
import { useDataSourceStore } from '../stores/data-source'
import { useAuthStore } from '../stores/auth'
import { createLegacyApi } from './legacy-api'

/** Backend results live only in the mounted preview, never in the saved design. */
export function useChartData(config: Ref<WidgetConfig>, preview: Ref<boolean>, restart: Ref<number>) {
  const data = useDataSourceStore(), auth = useAuthStore()
  const result = ref<BackendChartData>(), error = ref(''), pending = ref(false)
  watch([() => JSON.stringify(config.value.chartSource), preview, restart,
    () => data.config.apiBase, () => data.config.clientId, () => auth.authenticated], (_, __, cleanup) => {
    let active = true, timer: ReturnType<typeof setTimeout> | undefined
    cleanup(() => { active = false; clearTimeout(timer) })
    result.value = undefined; error.value = ''; pending.value = false
    const source = parseChartSource(config.value.chartSource)
    if (!preview.value || source.source === 'static') return
    if (!auth.authenticated) { error.value = '请先登录后查询图表数据'; return }
    if (!chartConfigured(source)) { error.value = '请在数据面板为图表系列选择点位或网关'; return }
    const connection = { ...data.config }
    const api = createLegacyApi(() => connection, () => auth.token, { onUnauthorized: auth.expire })
    const tick = async () => {
      if (!active) return
      pending.value = true
      try {
        const next = await queryChart(api, source, () => active)
        if (active) { result.value = next; error.value = '' }
      } catch (cause) {
        if (active) error.value = (cause as Error).message
      } finally {
        if (active) { pending.value = false; timer = setTimeout(tick, source.refreshSeconds * 1000) }
      }
    }
    void tick()
  }, { immediate: true })
  return { result, error, pending }
}
