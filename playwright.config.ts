import { existsSync } from 'node:fs'
import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests/e2e',
  use: {
    baseURL: 'http://127.0.0.1:5174',
    launchOptions: {
      executablePath:
        process.env.CHROMIUM_PATH ??
        (!process.env.CI && existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
    },
  },
  webServer: [
    { command: 'vite --host 127.0.0.1 --strictPort --port 5174 --mode demo', port: 5174 },
    {
      command: (process.env.CI ? 'vite preview' : 'vite') +
        ' --host 127.0.0.1 --strictPort --port 5175',
      port: 5175,
    },
  ],
})
