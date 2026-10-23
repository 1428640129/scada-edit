<script setup lang="ts">
import { useDraftClose } from '../core/useUnsavedClose'
import { reactive, ref, watch } from 'vue'
import { NModal, NButton, NInput, NInputNumber, NSelect, NAlert, useMessage } from 'naive-ui'
import { useDataSourceStore } from '../stores/data-source'
import { useAuthStore } from '../stores/auth'
import { createLegacyApi, validateConnection } from '../core/legacy-api'
const props = defineProps<{ show: boolean }>()
const emit = defineEmits<{ 'update:show': [value: boolean] }>()
const data = useDataSourceStore()
const auth = useAuthStore()
const message = useMessage()
const form = reactive({ ...data.config, username: '', password: '' })
const busy = ref(false)
const result = ref('')
const failed = ref(false)
watch(
  () => props.show,
  (show) => {
    if (show) {
      Object.assign(form, data.config, {
        username: data.username,
        password: data.password,
      })
      result.value = ''
    }
  },
  { immediate: true },
)
const configClose = useDraftClose(() => props.show, () => form, () => emit('update:show', false), { blocked: () => busy.value })
function save(connect = false) {
  try {
    validateConnection(form)
    data.configure(
      { ...form, mode: connect ? 'mqtt' : form.mode },
      { username: form.username, password: form.password },
    )
    if (connect) void data.connect()
    emit('update:show', false)
    message.success(connect ? '配置已保存，正在连接 MQTT' : '连接配置已保存')
  } catch (cause) {
    message.error((cause as Error).message)
  }
}
async function testApi() {
  busy.value = true
  result.value = ''
  try {
    const api = createLegacyApi(
      () => form,
      () => auth.token,
      {
        onUnauthorized: (token) => {
          if (form.apiBase === data.config.apiBase && form.clientId === data.config.clientId)
            auth.expire(token)
        },
      },
    )
    await api.list('/gateway/list', {}, 1, 1)
    failed.value = false
    result.value = '后台认证成功，可以读取点位目录'
  } catch (cause) {
    failed.value = true
    result.value = (cause as Error).message
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <NModal
    :show="show"
    preset="card"
    title="数据连接设置"
    class="connection-dialog"
    :style="{ width: '820px', maxWidth: 'calc(100vw - 40px)' }"
    @update:show="!$event && configClose.requestClose()"
  >
    <div class="connection-form">
      <div>
        <label class="field-label">数据源</label
        ><NSelect
          v-model:value="form.mode"
          :options="[
            { label: '演示数据', value: 'demo' },
            { label: '原系统 MQTT', value: 'mqtt' },
          ]"
        />
      </div>
      <div>
        <label class="field-label">API 地址</label
        ><NInput
          v-model:value="form.apiBase"
          :input-props="{ 'aria-label': 'API 地址' }"
          placeholder="/api"
        />
      </div>
      <div>
        <label class="field-label">后台 Client ID</label
        ><NInput v-model:value="form.clientId" :input-props="{ 'aria-label': '后台 Client ID' }" />
      </div>
      <div>
        <label class="field-label">登录账号</label>
        <NInput :value="auth.displayName" readonly :input-props="{ 'aria-label': '登录账号' }" />
      </div>
      <div class="connection-wide">
        <label class="field-label">MQTT WebSocket 地址</label
        ><NInput
          v-model:value="form.mqttUrl"
          :input-props="{ 'aria-label': 'MQTT 地址' }"
          placeholder="ws://服务器:8083/mqtt"
        />
      </div>
      <div>
        <label class="field-label">MQTT 用户名</label
        ><NInput
          v-model:value="form.username"
          :input-props="{ 'aria-label': 'MQTT 用户名' }"
          placeholder="未启用认证时留空"
        />
      </div>
      <div>
        <label class="field-label">MQTT 密码</label
        ><NInput
          v-model:value="form.password"
          type="password"
          show-password-on="click"
          :input-props="{ 'aria-label': 'MQTT 密码' }"
        />
      </div>
      <div>
        <label class="field-label">点位数据主题</label
        ><NInput v-model:value="form.pointTopic" :input-props="{ 'aria-label': '点位数据主题' }" />
      </div>
      <div>
        <label class="field-label">网关主题前缀</label
        ><NInput
          v-model:value="form.gatewayTopicPrefix"
          :input-props="{ 'aria-label': '网关主题前缀' }"
        />
      </div>
      <div>
        <label class="field-label">重连间隔（毫秒）</label
        ><NInputNumber v-model:value="form.reconnectPeriod" :min="1000" :max="60000" />
      </div>
    </div>
    <p class="muted-description">
      使用当前登录账号连接后台，登录凭据自动续期；MQTT 密码保存在当前浏览器会话，不随项目导出。
    </p>
    <NAlert v-if="result" :type="failed ? 'error' : 'success'" :show-icon="false">{{
      result
    }}</NAlert>
    <template #footer
      ><div class="connection-actions">
        <NButton :loading="busy" @click="testApi">测试后台</NButton>
        <NButton @click="save()">保存配置</NButton>
        <NButton type="primary" @click="save(true)">保存并连接</NButton>
      </div></template
    >
  </NModal>
</template>
