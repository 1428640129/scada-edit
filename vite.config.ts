import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  base: './',
  optimizeDeps: { include: ['hls.js', 'mpegts.js'] },
  server: {
    port: 8892,
    strictPort: true,
    proxy: {
      '/api': {
        target: process.env.SCADA_API_TARGET || 'http://192.168.0.215:8080',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
  build: { chunkSizeWarningLimit: 1600 },
})
