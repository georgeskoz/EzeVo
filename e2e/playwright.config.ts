import { defineConfig } from '@playwright/test'

// Drives the built apps against the local database. First: npm run db:reset && npm run build
export default defineConfig({
  workers: 1,
  timeout: 45_000,
  use: {
    actionTimeout: 10_000,
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
    timezoneId: 'America/Toronto',
    locale: 'en-CA',
    screenshot: 'only-on-failure',
  },
  webServer: [
    {
      command: 'npx vite preview ../apps/customer --port 4101 --strictPort',
      port: 4101,
    },
    { command: 'npx vite preview ../apps/cleaner --port 4103 --strictPort', port: 4103 },
    { command: 'node fake-stripe.mjs', port: 4110 },
    { command: 'npx vite preview ../apps/admin --port 4102 --strictPort', port: 4102 },
  ],
})
