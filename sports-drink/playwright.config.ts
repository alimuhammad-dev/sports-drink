import { defineConfig } from '@playwright/test'

// The quality gate owns a fresh production build and a dedicated loopback listener.
const gatePort = process.env.PACEFORM_GATE_PORT
if (gatePort && !/^[1-9]\d{0,4}$/.test(gatePort)) throw Error('Invalid gate preview port')
const baseURL = 'http://127.0.0.1:' + (gatePort || process.env.PACEFORM_PREVIEW_PORT || '4183')

export default defineConfig({
  testDir: './tests',
  timeout: 90_000,
  workers: 1,
  use: {
    baseURL,
    viewport: { width: 1440, height: 900 },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    launchOptions: { args: ['--enable-unsafe-swiftshader'] },
  },
  globalSetup: gatePort ? undefined : './tests/start-preview.mjs',
})
