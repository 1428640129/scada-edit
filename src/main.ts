import { createApp } from 'vue'
import { createPinia } from 'pinia'
import App from './App.vue'
import './styles.css'
import './reference-features.css'
import './appearance.css'
import './widgets.css'
import './devices.css'
import './scenes.css'

createApp(App).use(createPinia()).mount('#app')

import './data-source.css'
