<script setup lang="ts">
import { computed, ref } from 'vue'
import { NButton, NInput, NSelect, NAlert } from 'naive-ui'
import { useDataSourceStore } from '../stores/data-source'
import ConnectionSettings from './ConnectionSettings.vue'
import PointPicker from './PointPicker.vue'
import type { DataPoint } from '../core/types'
const data = useDataSourceStore()
const configOpen = ref(false),
  pickerOpen = ref(false),
  keyword = ref('')
const points = computed(() =>
  data.points.filter((point) =>
    (point.name + ' ' + point.id + ' ' + point.pointNum)
      .toLowerCase()
      .includes(keyword.value.toLowerCase()),
  ),
)
function picked(point: DataPoint) {
  data.registerPoints([point])
  data.setMode('mqtt')
  void data.connect()
}
</script>
<template>
  <div class="data-source-panel">
    <NSelect
      :value="data.config.mode"
      :options="[
        { label: '演示数据', value: 'demo' },
        { label: '原系统 MQTT', value: 'mqtt' },
      ]"
      data-testid="data-source-mode"
      @update:value="data.setMode"
    />
    <div class="data-connection-status" :data-status="data.status">
      <span class="status-dot"></span><strong>{{ data.statusText }}</strong>
    </div>
    <div class="data-source-actions">
      <NButton size="small" @click="configOpen = true">连接设置</NButton>
      <NButton
        v-if="
          data.config.mode === 'mqtt' &&
          !['connected', 'connecting', 'reconnecting'].includes(data.status)
        "
        size="small"
        type="primary"
        @click="data.connect()"
        >连接 MQTT</NButton
      >
      <NButton v-else-if="data.config.mode === 'mqtt'" size="small" @click="data.disconnect()"
        >断开连接</NButton
      >
    </div>
    <NAlert v-if="data.error || data.apiError" type="warning" :show-icon="false">{{
      data.error || data.apiError
    }}</NAlert>
    <p class="panel-description">
      {{
        data.config.mode === 'demo'
          ? '预览时使用演示数据刷新组件。'
          : '点位通过 MQTT 实时更新，可在属性面板绑定到组件。'
      }}
    </p>
    <NButton size="small" block @click="pickerOpen = true">浏览点位</NButton>
    <NInput
      v-model:value="keyword"
      size="small"
      clearable
      placeholder="搜索已加载点位"
      :input-props="{ 'aria-label': '搜索已加载点位' }"
    />
    <div class="point-list">
      <div v-for="point in points" :key="point.id" class="point-card">
        <div>
          <span>{{ point.name }}</span
          ><strong
            >{{
              point.value === null
                ? '—'
                : typeof point.value === 'boolean'
                ? point.value
                  ? '运行'
                  : '停止'
                : point.value
            }}
            <small>{{ point.unit }}</small></strong
          >
        </div>
        <code>{{ point.id }}</code>
        <small v-if="point.pointNum">IO：{{ point.pointNum }}</small>
      </div>
    </div>
    <div v-if="!points.length" class="data-note">从原系统选择点位，或为画布组件配置点位绑定。</div>
    <div v-if="data.config.mode === 'mqtt' && data.receivedAt" class="data-note">
      最近更新 {{ new Date(data.receivedAt).toLocaleTimeString()
      }}{{ data.status !== 'connected' ? ' · 连接已断开，显示最后收到的值' : '' }}
    </div>
    <NAlert
      v-if="data.commandMessage"
      :type="data.commandError ? 'error' : 'info'"
      :show-icon="false"
      >{{ data.commandMessage }}</NAlert
    >
    <ConnectionSettings v-model:show="configOpen" />
    <PointPicker v-model:show="pickerOpen" @select="picked" />
  </div>
</template>
