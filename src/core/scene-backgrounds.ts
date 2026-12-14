import { blankData } from './demo'
import { normalizeSettings } from './page-settings'
import { uid, type StudioPage, type StudioPen } from './types'
import { findSceneBackground, sceneBackgroundSize, sceneBackgroundSource, type SceneBackground } from './scene-background-catalog'
import { addAhuFanControls } from './ahu-scene'
import { addSoftwareParkEffects } from './software-park-scene'

export function createBackgroundScenePage(template: SceneBackground): StudioPage {
  const scene = findSceneBackground(template.id)
  if (!scene) throw new Error('不支持的场景底图')
  const pens: StudioPen[] = [
    {
      id: uid(), name: 'rectangle', label: `${scene.name}底图`,
      studioBackground: scene.id, image: sceneBackgroundSource(scene), imageRatio: false,
      x: 0, y: 0, ...sceneBackgroundSize, locked: 1, lineWidth: 0,
    },
    {
      id: uid(), name: 'text', label: '场景标题', text: scene.name,
      x: 48, y: 32, width: 1200, height: 62, fontSize: 38, fontWeight: '600',
      textColor: '#2d4760', textAlign: 'left', lineWidth: 0,
    },
    {
      id: uid(), name: 'text', label: '场景说明', text: scene.description,
      x: 48, y: 104, width: 1200, height: 32, fontSize: 18,
      textColor: '#637d96', textAlign: 'left', lineWidth: 0,
    },
  ]
  if (scene.id === 'ahu_fresh_air') addAhuFanControls(pens)
  if (scene.id === 'software_park') addSoftwareParkEffects(pens)
  const data = { ...blankData('light'), ...sceneBackgroundSize, pens, background: '#dce4ef', grid: false, rule: false }
  return {
    id: uid(), name: scene.name, data,
    settings: normalizeSettings({ ...sceneBackgroundSize, theme: 'light', followAppearance: false, ruler: false, snapToGrid: false }, data),
  }
}
