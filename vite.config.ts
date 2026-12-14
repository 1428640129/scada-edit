import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  base: './',
  optimizeDeps: { include: ['hls.js', 'mpegts.js'] },
  server: {
    port: 8891,
    strictPort: true,
    watch: { ignored: ['**/output/**', '**/test-results/**', '**/playwright-report/**'] },
    proxy: {
      '/api': {
        // 与 zt/engena-admin/apps/web-antd/vite.config.mts 的智境组态开发环境一致。
        target: process.env.SCADA_API_TARGET || 'http://192.168.0.11:8080',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
        ws: true,
      },
    },
  },
  build: { chunkSizeWarningLimit: 1600 },
})
