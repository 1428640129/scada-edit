import {defineConfig} from '@playwright/test'
import base from './playwright.config'
const origin=process.env.STUDIO_BASE_URL??'http://localhost:8891'
export default defineConfig({
  ...base,
  testMatch:[
    '**/ahu-scene.spec.ts','**/editor-keyboard-card.spec.ts','**/electrical-room-effects.spec.ts',
    '**/environment-scenes.spec.ts','**/matte-chiller.spec.ts','**/process-animation.spec.ts',
    '**/realistic-scenes.spec.ts','**/scene-backgrounds.spec.ts','**/scene-equipment-motion.spec.ts',
    '**/smart-park.spec.ts','**/software-park-apply.spec.ts','**/software-park-dynamics.spec.ts','**/software-park-effects.spec.ts',
  ],
  use:{...base.use,baseURL:origin,storageState:{cookies:[],origins:[{origin,localStorage:[{name:'xutu-studio.inspector-layout.v2',value:'{"mode":"docked"}'}]}]}},
})
