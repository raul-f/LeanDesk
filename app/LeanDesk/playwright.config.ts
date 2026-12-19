import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'tests/browser',
  outputDir: 'test-results/playwright',
  workers: 1,
  timeout: 90000,
  expect: { timeout: 30000 },
  reporter: 'list',
  use: {
    viewport: { width: 1366, height: 840 },
    launchOptions: { executablePath: process.env.LEANDESK_CHROMIUM },
    screenshot: 'only-on-failure',
  },
})
