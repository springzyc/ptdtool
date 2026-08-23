import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './desktop-tests',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: 'line',
  timeout: 60_000,
})
