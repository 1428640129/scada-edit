<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { NInput, NRadioGroup, NRadioButton } from 'naive-ui'
import {
  sceneLayoutOptions,
  sceneTemplates,
  type SceneLayoutKind,
  type SceneTemplate,
} from '../core/scenes'
import ModelThumbnail from './ModelThumbnail.vue'
import AppIcon from './AppIcon.vue'
import processAssets from '../assets/chiller-animation.json' with { type: 'json' }
import { sceneBackgrounds, sceneBackgroundSource, type SceneBackground } from '../core/scene-background-catalog'
import { realisticScenes } from '../core/realistic-scene-catalog'
import type { RealisticSceneDefinition } from '../core/realistic-scene-pages'
defineProps<{ disabled: boolean; parkEffectsAvailable?: boolean }>()
const emit = defineEmits<{
  create: [scene: SceneTemplate, theme: 'light' | 'dark', layout: SceneLayoutKind]
  chiller: []
  background: [scene: SceneBackground]
  realistic: [scene: RealisticSceneDefinition]
  applyParkEffects: []
  smartPark: []
}>()
const collection = ref<'backgrounds' | 'models' | 'realistic'>('backgrounds')
const theme = ref<'light' | 'dark'>('dark')
const layout = ref<SceneLayoutKind>('focus')
const category = ref('全部')
const search = ref('')
const showSmartPark = computed(()=>collection.value==='realistic'&&['全部','园区校园'].includes(category.value)&&'智慧公园 喷灌 草坪 乔木 灯光 数字孪生'.includes(search.value.trim()))
watch(collection, () => { category.value = '全部' })
const categories = computed(() => collection.value !== 'models'
  ? [...new Set(sceneBackgrounds.map(scene => scene.category))]
  : sceneTemplates.map(scene => scene.name))
const backgrounds = computed(() => sceneBackgrounds.filter(scene =>
  (category.value === '全部' || scene.category === category.value) &&
  (scene.name + scene.description + scene.category).includes(search.value.trim())))
const realistic = computed(()=>realisticScenes.filter(scene=>{
  const background=sceneBackgrounds.find(background=>background.id===scene.id)!
  return (category.value==='全部'||background.category===category.value)&&(scene.name+scene.description+background.category).includes(search.value.trim())
}))
const showChiller = computed(() => collection.value !== 'realistic' && ['全部', '暖通系统'].includes(category.value) && '冷站水流与风扇 叶片启动 暖通 空调'.includes(search.value.trim()))
const currentLayout = computed(() => sceneLayoutOptions.find((option) => option.id === layout.value)!)
const scenes = computed(() =>
  sceneTemplates.filter(
    (s) =>
      (category.value === '全部' || s.name === category.value) &&
      (s.name + s.description).includes(search.value.trim()),
  ),
)
</script>
<template>
  <div class="resource-library scene-library">
    <div class="library-search">
      <NInput
        v-model:value="search"
        placeholder="搜索场景…"
        :input-props="{ 'aria-label': '搜索场景' }"
        clearable
        ><template #prefix><AppIcon name="search" :size="16" /></template
      ></NInput>
    </div>
    <div class="scene-collection-picker" role="group" aria-label="场景类型">
      <button type="button" :class="{ active: collection === 'backgrounds' }" :aria-pressed="collection === 'backgrounds'" aria-label="常用底图" @click="collection = 'backgrounds'">常用底图<span>{{ sceneBackgrounds.length }}</span></button>
      <button type="button" :class="{ active: collection === 'realistic' }" :aria-pressed="collection === 'realistic'" aria-label="写实三维" @click="collection = 'realistic'">写实三维<span>{{ realisticScenes.length + 1 }}</span></button>
      <button type="button" :class="{ active: collection === 'models' }" :aria-pressed="collection === 'models'" aria-label="三维模板" @click="collection = 'models'">三维模板<span>{{ sceneTemplates.length }}</span></button>
    </div>
    <div class="scene-filters">
      <button
        v-for="name in ['全部', ...categories]"
        :key="name"
        :class="{ active: category === name }"
        @click="category = name"
      >
        {{ name }}
      </button>
    </div>
    <NRadioGroup v-if="collection === 'models'" v-model:value="theme" size="small" class="template-theme" :disabled="disabled">
      <NRadioButton value="dark">深色场景</NRadioButton
      ><NRadioButton value="light">浅色场景</NRadioButton>
    </NRadioGroup>
    <div v-if="collection === 'models'" class="scene-layout-picker">
      <div class="scene-layout-heading">
        <strong>布局方式</strong><small>{{ currentLayout.description }}</small>
      </div>
      <div class="scene-layout-switch" role="group" aria-label="场景布局">
        <button
          v-for="option in sceneLayoutOptions"
          :key="option.id"
          type="button"
          :class="{ active: layout === option.id }"
          :aria-pressed="layout === option.id"
          :disabled="disabled"
          :title="option.name"
          @click="layout = option.id"
        >
          {{ option.name }}
        </button>
      </div>
    </div>
    <p v-else class="scene-background-hint">{{collection === 'realistic' ? '1920 × 1080 · 可旋转三维 · 运行交互' : '1920 × 1080 · 标题可编辑 · 右侧预留控件空间'}}</p>
    <button v-if="parkEffectsAvailable && collection === 'backgrounds'" type="button" class="scene-apply-effects" :disabled="disabled" aria-label="应用水景和灯光到当前页" @click="emit('applyParkEffects')">给当前底图添加水景与灯光</button>
    <div class="library-scroll scene-card-list">
      <template v-if="collection === 'backgrounds'">
        <button v-for="scene in backgrounds" :key="scene.id" class="scene-card scene-background-card light" data-scene-type="background" :disabled="disabled" :aria-label="'使用场景 ' + scene.name" :title="`使用${scene.name}创建 1920×1080 画布`" @click="emit('background', scene)">
          <div class="scene-thumbnail scene-background-thumbnail">
            <img :src="sceneBackgroundSource(scene, true)" alt="" loading="lazy" decoding="async" />
            <span class="scene-thumb-tag">{{ scene.id === 'ahu_fresh_air' ? '风机启停' : scene.id === 'software_park' ? '水景 / 灯光' : '16:9 底图' }}</span>
          </div>
          <div class="scene-card-copy"><strong>{{ scene.name }}</strong><span>{{ scene.description }}</span><small>1920 × 1080 · {{ scene.id === 'ahu_fresh_air' ? '停机静止 · 启动旋转' : scene.id === 'software_park' ? '水景流动 · 照明独立开关' : '灰白磨砂 · 可叠加控件' }}</small></div>
        </button>
      </template>
      <template v-else-if="collection === 'realistic'">
        <button v-if="showSmartPark" class="scene-card scene-smart-park-card" data-scene-type="smart-park" :disabled="disabled" aria-label="使用三维场景 智慧公园" @click="emit('smartPark')">
          <div class="scene-thumbnail scene-background-thumbnail"><ModelThumbnail kind="smart-park" /><span class="scene-thumb-tag">喷灌 / 灯光 / 设备定位</span></div>
          <div class="scene-card-copy"><strong>智慧公园 · 数字孪生</strong><span>草坪与乔木、粒子喷灌、灯光控制和设备面板</span><small>1920 × 1080 · 可旋转三维 · 交互示例</small></div>
        </button>
        <button v-for="scene in realistic" :key="scene.id" class="scene-card scene-environment-card" data-scene-type="realistic" :disabled="disabled" :aria-label="'使用三维场景 ' + scene.name" @click="emit('realistic',scene)">
          <div class="scene-thumbnail scene-background-thumbnail"><ModelThumbnail :kind="scene.kind" /><span class="scene-thumb-tag">{{scene.kind==='environment-electrical'?'通断电 / 仪表 / 流光':'真实材质 / 环境光影'}}</span></div>
          <div class="scene-card-copy"><strong>{{ scene.name }}</strong><span>{{ scene.description }}</span><small>1920 × 1080 · 写实环境 · 运行交互</small></div>
        </button>
      </template>
      <template v-else>
      <button
        v-for="scene in scenes"
        :key="scene.id"
        class="scene-card"
        data-scene-type="template"
        :class="[theme, `scene-card-layout-${layout}`]"
        :disabled="disabled"
        :aria-label="'使用场景 ' + scene.name"
        :title="`使用${scene.name}创建${currentLayout.name}画布`"
        @click="emit('create', scene, theme, layout)"
      >
        <div class="scene-thumbnail">
          <span class="scene-thumb-heading"></span
          ><ModelThumbnail :kind="scene.id" :color="scene.color" />
          <div class="scene-thumb-layout" aria-hidden="true">
            <i v-for="cell in 7" :key="cell"></i>
          </div>
          <span class="scene-thumb-tag">{{ currentLayout.name }}</span>
        </div>
        <div class="scene-card-copy">
          <strong>{{ scene.name }}</strong
          ><span>{{ scene.description }}</span
          ><small>1920 × 1080 · {{ currentLayout.name }} · 可编辑</small>
        </div>
      </button>
      </template>
      <button v-if="showChiller" class="scene-card light" data-scene-type="animated" :disabled="disabled" aria-label="使用场景 冷站水流与风扇" @click="emit('chiller')">
        <div class="scene-thumbnail"><img :src="processAssets.background" alt="冷站场景" style="width:100%;height:100%;object-fit:cover;object-position:left" /><span class="scene-thumb-tag">原图动态</span></div>
        <div class="scene-card-copy"><strong>冷站水流与风扇</strong><span>9个风扇渐进启动，管路柔和水流，逐件可编辑</span><small>1920 × 1080 · 可绑定运行点位</small></div>
      </button>
      <p v-if="!(collection === 'backgrounds' ? backgrounds.length : collection === 'realistic' ? realistic.length : scenes.length) && !showChiller && !showSmartPark" class="muted-description empty-search">没有匹配的场景</p>
    </div>
  </div>
</template>
