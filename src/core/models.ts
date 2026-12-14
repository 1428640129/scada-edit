import { createWidget } from './widgets'
import { modelCatalog, createModelSettings } from './model-catalog'
import type { SymbolDefinition } from './symbols'
import { isRealisticModel } from './realistic-scene-catalog'
import { isEnvironmentModel } from './environment-catalog'
export const modelSymbols: SymbolDefinition[] = modelCatalog.map((model) => ({
  key: 'model-' + model.kind,
  label: model.name,
  category: '3D模型',
  group: model.category,
  icon: 'model',
  pen: {
    name: 'studioWidget',
    width: model.kind === 'smart-park' ? 960 : isRealisticModel(model.kind) ? 960 : 640,
    height: model.kind === 'smart-park' || isEnvironmentModel(model.kind) ? 540 : isRealisticModel(model.kind) ? 660 : 440,
    fontSize: 16,
    lineWidth: 0,
    text: '',
    disableInput: true,
    widget: {
      ...createWidget('model3d', model.name),
      theme: model.kind === 'park' || isEnvironmentModel(model.kind) ? 'dark' : isRealisticModel(model.kind) ? 'light' : 'canvas',
      color: model.color,
      model: createModelSettings(model.kind),
    },
  },
}))
