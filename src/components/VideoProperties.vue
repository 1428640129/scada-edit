<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { NInput, NSelect, NSwitch, NInputNumber, NButton } from 'naive-ui'
import { parseWidget, type WidgetConfig } from '../core/widgets'
import { createVideoSettings, videoOutputOptions, type VideoSettings } from '../core/video'
import { createVideoApi } from '../core/video-api'
import { useDataSourceStore } from '../stores/data-source'
import { textId } from '../core/point-protocol'
import AppIcon from './AppIcon.vue'
const props = defineProps<{ widget: WidgetConfig; embedded?: boolean }>()
const emit = defineEmits<{ update: [widget: WidgetConfig] }>()
const settings = computed(() => props.widget.video || createVideoSettings())
const source = ref(''),
  rtsp = ref(''),
  preferred = ref(''),
  poster = ref(''),
  error = ref('')
watch(
  () => JSON.stringify(settings.value),
  () => {
    source.value = settings.value.source
    rtsp.value = settings.value.rtspUrl
    preferred.value = settings.value.preferredStreamCode
    poster.value = settings.value.poster
    error.value = ''
  },
  { immediate: true },
)
function update(patch: Partial<VideoSettings>) {
  try {
    emit('update', parseWidget({ ...props.widget, video: { ...settings.value, ...patch } }))
    error.value = ''
  } catch (cause) {
    error.value = (cause as Error).message
  }
}
const api = createVideoApi(useDataSourceStore().api)
const devices = ref<Record<string, unknown>[]>([]),
  channels = ref<Record<string, unknown>[]>([])
const devicePage = ref(0),
  channelPage = ref(0),
  deviceTotal = ref(0),
  channelTotal = ref(0)
const deviceBusy = ref(false),
  channelBusy = ref(false),
  catalogError = ref('')
let deviceEpoch = 0,
  channelEpoch = 0,
  deviceSearch = ''
onBeforeUnmount(() => {
  deviceEpoch++
  channelEpoch++
})
const statusLabel = (value: unknown) =>
  ({ ONLINE: '在线', ON: '在线', OFFLINE: '离线', OFF: '离线' })[textId(value)] ||
  textId(value) ||
  '未知'
const deviceOptions = computed(() => {
  const options = devices.value
    .filter((row) => textId(row.deviceId))
    .map((row) => ({
      value: textId(row.deviceId),
      label: `${textId(row.name) || textId(row.deviceId)}（${statusLabel(row.status)}）`,
    }))
  if (
    settings.value.deviceId &&
    !options.some((option) => option.value === settings.value.deviceId)
  )
    options.unshift({
      value: settings.value.deviceId,
      label: settings.value.deviceName || settings.value.deviceId,
    })
  return options
})
const channelOptions = computed(() => {
  const options = channels.value
    .filter((row) => textId(row.channelId))
    .map((row) => ({
      value: textId(row.channelId),
      label: `${textId(row.name) || textId(row.channelId)}（${statusLabel(row.status)}）`,
    }))
  if (
    settings.value.channelId &&
    !options.some((option) => option.value === settings.value.channelId)
  )
    options.unshift({
      value: settings.value.channelId,
      label: settings.value.channelName || settings.value.channelId,
    })
  return options
})
async function loadDevices(query = '', append = false) {
  if (append && deviceBusy.value) return
  const version = ++deviceEpoch,
    page = append ? devicePage.value + 1 : 1
  deviceSearch = query
  deviceBusy.value = true
  catalogError.value = ''
  try {
    const result = await api.devices(query, page)
    if (version !== deviceEpoch) return
    devices.value = append ? [...devices.value, ...result.rows] : result.rows
    devicePage.value = page
    deviceTotal.value = result.total
  } catch (cause) {
    if (version === deviceEpoch) catalogError.value = (cause as Error).message
  } finally {
    if (version === deviceEpoch) deviceBusy.value = false
  }
}
async function loadChannels(id = settings.value.deviceId, append = false) {
  if (!id || (append && channelBusy.value)) return
  const version = ++channelEpoch,
    page = append ? channelPage.value + 1 : 1
  channelBusy.value = true
  catalogError.value = ''
  try {
    const result = await api.channels(id, page)
    if (version !== channelEpoch || settings.value.deviceId !== id) return
    channels.value = append ? [...channels.value, ...result.rows] : result.rows
    channelPage.value = page
    channelTotal.value = result.total
  } catch (cause) {
    if (version === channelEpoch) catalogError.value = (cause as Error).message
  } finally {
    if (version === channelEpoch) channelBusy.value = false
  }
}
function chooseDevice(id: string | null) {
  channelEpoch++
  channels.value = []
  channelPage.value = 0
  channelTotal.value = 0
  channelBusy.value = false
  update({
    deviceId: id || '',
    deviceName: textId(devices.value.find((row) => textId(row.deviceId) === id)?.name),
    channelId: '',
    channelName: '',
  })
  if (id) void loadChannels(id)
}
function chooseChannel(id: string | null) {
  update({
    channelId: id || '',
    channelName: textId(channels.value.find((row) => textId(row.channelId) === id)?.name),
  })
}
</script>
<template>
  <section class="video-properties" :class="{ 'is-embedded': embedded }">
    <div class="video-settings-heading">
      <AppIcon name="monitor" :size="15" /><strong>监控视频</strong><span>预览时播放</span>
    </div>
    <label class="video-field"
      >视频来源<NSelect
        :value="settings.sourceKind"
        :options="[
          { label: '国标设备管理', value: 'gb' },
          { label: '第三方 RTSP 流播放', value: 'rtsp' },
          { label: '直接播放地址', value: 'direct' },
        ]"
        @update:value="update({ sourceKind: $event })"
        data-testid="video-source-kind"
    /></label>
    <template v-if="settings.sourceKind === 'gb'">
      <label class="video-field"
        >国标设备<NSelect
          :value="settings.deviceId || null"
          :options="deviceOptions"
          :loading="deviceBusy"
          filterable
          remote
          clearable
          placeholder="选择后台国标设备"
          @search="loadDevices($event)"
          @update:show="$event && loadDevices()"
          @update:value="chooseDevice"
          data-testid="video-gb-device"
      /></label>
      <div class="video-catalog-footer">
        <span v-if="settings.deviceId" class="video-selection-id">{{ settings.deviceId }}</span
        ><NButton text size="tiny" :loading="deviceBusy" @click="loadDevices()">刷新设备</NButton>
      </div>
      <NButton
        v-if="devices.length < deviceTotal"
        text
        size="tiny"
        @click="loadDevices(deviceSearch, true)"
        >加载更多设备</NButton
      >
      <label class="video-field"
        >设备通道<NSelect
          :value="settings.channelId || null"
          :options="channelOptions"
          :loading="channelBusy"
          :disabled="!settings.deviceId"
          filterable
          clearable
          placeholder="选择设备通道"
          @update:show="$event && loadChannels()"
          @update:value="chooseChannel"
          data-testid="video-gb-channel"
      /></label>
      <div class="video-catalog-footer">
        <span v-if="settings.channelId" class="video-selection-id">{{ settings.channelId }}</span
        ><NButton
          text
          size="tiny"
          :disabled="!settings.deviceId"
          :loading="channelBusy"
          @click="loadChannels()"
          >刷新通道</NButton
        >
      </div>
      <NButton
        v-if="channels.length < channelTotal"
        text
        size="tiny"
        @click="loadChannels(settings.deviceId, true)"
        >加载更多通道</NButton
      >
      <p class="video-settings-note">从后台已接入的设备和通道中选择，进入预览后自动申请播放。</p>
      <label class="video-field"
        >RTP 传输<NSelect
          :value="settings.rtpMode"
          :options="[
            { label: 'UDP', value: 'UDP' },
            { label: 'TCP 被动', value: 'TCP_PASSIVE' },
            { label: 'TCP 主动', value: 'TCP_ACTIVE' },
          ]"
          @update:value="update({ rtpMode: $event })"
      /></label>
    </template>
    <template v-else-if="settings.sourceKind === 'rtsp'">
      <label class="video-field"
        >RTSP 地址<NInput
          v-model:value="rtsp"
          type="password"
          show-password-on="click"
          :input-props="{ 'aria-label': 'RTSP 地址', autocomplete: 'off', spellcheck: false }"
          placeholder="rtsp://摄像头地址/视频路径"
          @change="update({ rtspUrl: rtsp })"
      /></label>
      <label class="video-field"
        >拉流传输<NSelect
          :value="settings.transport"
          :options="[
            { label: 'TCP', value: 'TCP' },
            { label: 'UDP', value: 'UDP' },
          ]"
          @update:value="update({ transport: $event })"
          data-testid="video-rtsp-transport"
      /></label>
      <label class="video-field"
        >来源编码（单路）<NInput
          v-model:value="preferred"
          placeholder="可留空，由后端生成"
          :input-props="{ 'aria-label': '视频来源编码' }"
          @change="update({ preferredStreamCode: preferred })"
      /></label>
      <p class="video-settings-note">按后台第三方 RTSP 的参数填写，由后台转为所选协议播放。</p>
    </template>
    <label v-if="settings.sourceKind !== 'direct'" class="video-field"
      >输出协议<NSelect
        :value="settings.outputProtocol"
        :options="videoOutputOptions"
        @update:value="update({ outputProtocol: $event })"
        data-testid="video-output-protocol"
    /></label>
    <p v-if="catalogError" role="alert" class="video-settings-error">{{ catalogError }}</p>
    <template v-if="settings.sourceKind === 'direct'">
      <label class="video-field"
        >播放方式<NSelect
          :value="settings.protocol"
          :options="[
            { label: '自动识别', value: 'auto' },
            { label: 'HLS 视频（m3u8）', value: 'hls' },
            { label: '普通视频（MP4 / WebM）', value: 'native' },
            { label: '监控平台页面', value: 'iframe' },
          ]"
          @update:value="update({ protocol: $event })"
          data-testid="video-protocol"
      /></label>
      <label class="video-field"
        >{{ settings.protocol === 'iframe' ? '平台播放页地址' : '视频地址'
        }}<NInput
          v-model:value="source"
          type="textarea"
          :autosize="{ minRows: 2, maxRows: 4 }"
          :input-props="{ 'aria-label': '监控视频地址', spellcheck: false }"
          placeholder="粘贴视频播放地址"
          @change="update({ source })"
      /></label>
      <p class="video-settings-note">
        {{
          settings.protocol === 'iframe'
            ? '填写允许嵌入的监控平台播放页地址。'
            : '支持 m3u8、MP4 / WebM。RTSP 请先通过视频平台转换为网页播放地址。'
        }}
      </p>
    </template>
    <p v-if="error" role="alert" class="video-settings-error">{{ error }}</p>
    <template v-if="settings.sourceKind !== 'direct' || settings.protocol !== 'iframe'">
      <div
        v-if="
          ['HTTP_FLV', 'WS_FLV'].includes(settings.outputProtocol) &&
          settings.sourceKind !== 'direct'
        "
        class="video-setting-row"
      >
        <span>仅画面（兼容音频）</span
        ><NSwitch
          :value="settings.videoOnly"
          aria-label="视频仅画面"
          @update:value="update({ videoOnly: $event })"
        />
      </div>
      <div class="video-setting-row">
        <span>自动播放</span
        ><NSwitch
          :value="settings.autoplay"
          aria-label="视频自动播放"
          @update:value="update({ autoplay: $event })"
        />
      </div>
      <div class="video-setting-row">
        <span>默认静音</span
        ><NSwitch
          :value="settings.muted"
          aria-label="视频默认静音"
          @update:value="update({ muted: $event })"
        />
      </div>
      <div class="video-setting-row">
        <span>显示控制栏</span
        ><NSwitch
          :value="settings.controls"
          aria-label="视频控制栏"
          @update:value="update({ controls: $event })"
        />
      </div>
      <label class="video-field"
        >画面适配<NSelect
          :value="settings.fit"
          :options="[
            { label: '完整显示', value: 'contain' },
            { label: '填满画面', value: 'cover' },
          ]"
          @update:value="update({ fit: $event })"
      /></label>
      <details class="video-advanced">
        <summary>封面与断线重连<AppIcon name="select" :size="13" /></summary>
        <label class="video-field"
          >封面图片地址<NInput
            v-model:value="poster"
            :input-props="{ 'aria-label': '视频封面地址' }"
            placeholder="可选，填写图片地址"
            @change="update({ poster })"
        /></label>
        <div class="video-setting-row">
          <span>自动重连</span
          ><NSwitch
            :value="settings.retryCount > 0"
            aria-label="视频自动重连"
            @update:value="update({ retryCount: $event ? 3 : 0 })"
          />
        </div>
        <div v-if="settings.retryCount > 0" class="video-number-grid">
          <label class="video-field"
            >最多重试<NInputNumber
              :value="settings.retryCount"
              :min="1"
              :max="10"
              :precision="0"
              :input-props="{ 'aria-label': '视频重连次数' }"
              @update:value="update({ retryCount: $event ?? 3 })" /></label
          ><label class="video-field"
            >间隔（秒）<NInputNumber
              :value="settings.retryDelay"
              :min="1"
              :max="30"
              :precision="0"
              :input-props="{ 'aria-label': '视频重连间隔' }"
              @update:value="update({ retryDelay: $event ?? 3 })"
          /></label>
        </div>
      </details>
    </template>
  </section>
</template>
<style scoped>
.video-properties {
  padding: 18px;
  display: grid;
  gap: 12px;
  border-bottom: 1px solid var(--studio-border, #edf0f5);
  color: var(--studio-text, #303d53);
  font-size: 12px;
}
.video-properties.is-embedded {
  padding: 0;
  margin-top: 18px;
  border: 0;
}
.video-settings-heading {
  display: flex;
  align-items: center;
  gap: 7px;
}
.video-settings-heading > svg {
  color: var(--studio-accent, #3564e4);
}
.video-settings-heading strong {
  font-size: 12px;
  font-weight: 600;
  flex: 1;
}
.video-settings-heading > span {
  color: var(--studio-muted, #96a2b5);
  font-size: 10px;
}
.video-field {
  display: grid;
  gap: 7px;
  color: var(--studio-secondary, #78869c);
  font-size: 11px;
  min-width: 0;
}
.video-setting-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  color: var(--studio-secondary, #78869c);
  font-size: 11px;
  gap: 12px;
}
.video-settings-note {
  color: var(--studio-muted, #929db0);
  font-size: 11px;
  line-height: 1.7;
  margin: 0;
}
.video-settings-error {
  margin: 0;
  color: #dc6767;
  line-height: 1.6;
  font-size: 11px;
}
.video-advanced {
  border-top: 1px solid var(--studio-border, #edf0f5);
  padding-top: 12px;
}
.video-advanced > summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  cursor: pointer;
  list-style: none;
  color: var(--studio-secondary, #78869c);
  font-size: 11px;
}
.video-advanced > summary::-webkit-details-marker {
  display: none;
}
.video-advanced > .video-field,
.video-advanced > .video-setting-row {
  margin-top: 12px;
}
.video-number-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin-top: 12px;
}
.video-number-grid :deep(.n-input-number) {
  min-width: 0;
  width: 100%;
}
.video-catalog-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  margin-top: -6px;
  min-width: 0;
}
.video-selection-id {
  color: var(--studio-muted, #8f9cb0);
  font-size: 10px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  user-select: text;
}
.video-catalog-footer :deep(.n-button) {
  margin-left: auto;
  font-size: 10px;
}
</style>
