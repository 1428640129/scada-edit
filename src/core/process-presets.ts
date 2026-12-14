import assets from '../assets/chiller-animation.json' with { type: 'json' }
import type { SymbolDefinition } from './symbols'
import { defaultAnimation } from './behaviors'

export const processAnimationSymbols: SymbolDefinition[] = [
  {
    key: 'process-fan', label: '旋转叶片', group: '工艺组件', icon: 'fan',
    pen: {
      name: 'rectangle', image: assets.rotor, imageRatio: false, lineWidth: 0,
      width: 100, height: 44, rotate: 8,
      studioAnimation: { ...defaultAnimation, kind: 'fan', duration: 1600 },
    },
  },
  {
    key: 'process-fluid', label: '柔和水流', group: '工艺组件', icon: 'activity',
    pen: {
      name: 'line', type: 1, lineName: 'curve', width: 260, height: 70,
      lineWidth: 8, color: '#bdeafa', fromArrow: '', toArrow: '',
      anchors: [
        { id: '0', x: 0, y: 1 },
        { id: '1', x: .65, y: 1, next: { x: 1, y: 1 } },
        { id: '2', x: 1, y: 0 },
      ],
      studioAnimation: { ...defaultAnimation, kind: 'fluid', duration: 4800, color: '#bdeafa' },
    },
  },
  {
    key: 'process-centrifugal-fan', label: '新风机叶轮', group: '工艺组件', icon: 'fan',
    pen: {
      name: 'rectangle', image: assets.rotor, imageRatio: false, lineWidth: 0,
      width: 80, height: 67,
      studioAnimation: { ...defaultAnimation, kind: 'fan', duration: 1700, startup: 1600, autoPlay: false },
    },
  },
  {
    key: 'process-water', label: '水面波纹', group: '工艺组件', icon: 'activity',
    pen: {
      name: 'line', type: 1, close: true, lineName: 'line', width: 220, height: 100,
      lineWidth: 0, fromArrow: '', toArrow: '',
      anchors: [{ id: '0', x: 0, y: .3 }, { id: '1', x: .7, y: 0 }, { id: '2', x: 1, y: .6 }, { id: '3', x: .2, y: 1 }],
      studioAnimation: { ...defaultAnimation, kind: 'water', waterMode: 'surface', duration: 6000, amplitude: 2, color: '#effaff' },
    },
  },
]
