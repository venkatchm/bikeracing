import { defineConfig, devices } from '@playwright/test';
// Chromium runs with the real GPU. WebKit is Playwright's build of Safari's engine: close to iPhone Safari, not identical to it.
export default defineConfig({
  testDir: 'tests/e2e', timeout: 50_000, fullyParallel: true, workers: 4, retries: 0, reporter: [['list'], ['json', { outputFile: 'reports/e2e.json' }]], outputDir: 'reports/e2e-artifacts',
  use: { baseURL: 'http://localhost:4183', screenshot: 'only-on-failure', trace: 'off' },
  webServer: { command: 'npx vite build --logLevel error && npx vite preview --port 4183 --strictPort --bypass-lock', url: 'http://localhost:4183', reuseExistingServer: false, timeout: 40_000 },
  projects: [
    { name: 'desktop-chromium', testIgnore: /mobile/, use: { viewport: { width: 1280, height: 720 }, launchOptions: { args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] }, channel: 'chromium' } },
    { name: 'mobile-webkit', testMatch: /mobile/, use: { ...devices['iPhone 15 Pro landscape'] } },
  ],
});
