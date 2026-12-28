import { existsSync } from 'node:fs'
import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: 'tests/e2e',
  testIgnore: process.env.MT02_EMAIL
    ? []
    : ['**/move-in.spec.ts', '**/billing.spec.ts', '**/reading-route.spec.ts', '**/group-billing.spec.ts', '**/checkout.spec.ts', '**/owner-receivables.spec.ts'],
  use: {
    baseURL: 'http://127.0.0.1:5174',
    launchOptions: {
      executablePath:
        process.env.CHROMIUM_PATH ??
        (!process.env.CI && existsSync('/usr/bin/chromium')
          ? '/usr/bin/chromium'
          : undefined),
    },
  },
  webServer: [
    ...(process.env.MT02_EMAIL
      ? [{ command: 'npm run dev:integration', port: 5176 }]
      : []),
    {
      command: 'vite --host 127.0.0.1 --strictPort --port 5174 --mode demo',
      port: 5174,
    },
    {
      command:
        (process.env.CI ? 'vite preview' : 'vite') +
        ' --host 127.0.0.1 --strictPort --port 5175',
      port: 5175,
    },
  ],
})
