import { defineConfig } from "@playwright/test";

// Runs against the browser build (src/lib/mockBackend.ts stands in for the
// native side) and the local dev relay. Set PW_CHROMIUM to use a preinstalled browser.
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  use: {
    baseURL: "http://127.0.0.1:1441",
    viewport: { width: 1280, height: 800 },
    launchOptions: { executablePath: process.env.PW_CHROMIUM || undefined }
  },
  webServer: [
    {
      command: "PORT=8797 npx tsx relay/dev-server.ts",
      port: 8797,
      reuseExistingServer: true
    },
    {
      command: "VITE_RELAY_URL=ws://127.0.0.1:8797 npx vite --host 127.0.0.1 --port 1441 --strictPort",
      url: "http://127.0.0.1:1441",
      reuseExistingServer: true
    }
  ]
});
