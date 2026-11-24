import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests',
  timeout: 40_000,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: process.env.STUDIO_BASE_URL ?? 'http://localhost:8891',
    channel: 'chrome',
    viewport: { width: 1440, height: 900 },
    headless: true,
    screenshot: 'only-on-failure',
  },
})
