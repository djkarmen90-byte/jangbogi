import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  expect: { timeout: 20_000 },
  workers: 1,
  reporter: [['list']],
  webServer: { command: 'npm run preview -- --strictPort', url: 'http://localhost:4173', reuseExistingServer: true },
});
