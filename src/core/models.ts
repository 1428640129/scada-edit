import { createWidget } from './widgets'
import { modelCatalog, createModelSettings } from './model-catalog'
import type { SymbolDefinition } from './symbols'
export const modelSymbols: SymbolDefinition[] = modelCatalog.map((model) => ({
  key: 'model-' + model.kind,
  label: model.name,
  category: '3D模型',
  group: model.category,
  icon: 'model',
  pen: {
    name: 'studioWidget',
    width: 640,
    height: 440,
    fontSize: 16,
    lineWidth: 0,
    text: '',
    disableInput: true,
    widget: {
      ...createWidget('model3d', model.name),
      theme: model.kind === 'park' ? 'dark' : 'canvas',
      color: model.color,
      model: createModelSettings(model.kind),
    },
  },
}))
