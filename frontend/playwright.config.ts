import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';
import { API_PORT, API_URL, INVITE_CODE, WEB_PORT, WEB_URL } from './e2e/env';

const backendDir = path.resolve(__dirname, '../backend');
const python = existsSync(path.join(backendDir, '.venv/bin/python')) ? '.venv/bin/python' : 'python3';
// A throwaway SQLite file per run, so tests never touch your local nutriva_local.db.
const dbPath = path.join(tmpdir(), 'nutriva-e2e.db');

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: process.env.CI ? 1 : 2,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    ...devices['Pixel 7'],
    baseURL: WEB_URL,
    // Local runs use the installed Google Chrome; CI installs Playwright's Chromium.
    channel: process.env.PW_CHANNEL ?? (process.env.CI ? undefined : 'chrome'),
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: [
    {
      command: `rm -f "${dbPath}" && ${python} -m uvicorn app.main:app --port ${API_PORT}`,
      cwd: backendDir,
      url: `${API_URL}/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        ENV: 'test',
        LOCAL_DB_PATH: dbPath,
        CORS_ORIGINS: WEB_URL,
        FAMILY_INVITE_CODE: INVITE_CODE,
        // Force the offline paths even if backend/.env holds real cloud keys.
        SUPABASE_URL: '',
        SUPABASE_SERVICE_ROLE_KEY: '',
        AZURE_OPENAI_ENDPOINT: '',
        AZURE_OPENAI_API_KEY: '',
        AZURE_SPEECH_KEY: '',
        FITBIT_CLIENT_ID: '',
      },
    },
    {
      command: `npm run build && npx next start --port ${WEB_PORT}`,
      url: WEB_URL,
      reuseExistingServer: false,
      timeout: 300_000,
      env: {
        NEXT_PUBLIC_API_BASE_URL: API_URL,
        NEXT_PUBLIC_SUPABASE_URL: '',
        NEXT_PUBLIC_SUPABASE_ANON_KEY: '',
        NEXT_DIST_DIR: '.next-e2e',
      },
    },
  ],
});
