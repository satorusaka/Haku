import { defineConfig } from "@playwright/test"

// Opt-in rehearsal against a disposable Server v1 (D5). Point HAKU_E2E_ORIGIN at an isolated HTTPS
// origin whose /studio/ serves this app's build and whose other paths reach Server v1, so the
// existing OIDC callback works unchanged. See e2e/README.md.
const origin = process.env.HAKU_E2E_ORIGIN
const executablePath = process.env.HAKU_CHROMIUM
const certificatePin = process.env.HAKU_E2E_TLS_SPKI
const launchOptions = {
  ...(executablePath ? { executablePath } : {}),
  ...(certificatePin ? { args: [`--ignore-certificate-errors-spki-list=${certificatePin}`] } : {}),
}

export default defineConfig({
  testDir: "./e2e",
  outputDir: "./e2e/test-results",
  testMatch: "**/*.e2e.ts",
  workers: 1,
  timeout: 60_000,
  reporter: [["list"]],
  use: {
    baseURL: origin ? new URL("/studio/", origin).href : undefined,
    ignoreHTTPSErrors: process.env.HAKU_E2E_INSECURE_TLS === "1",
    ...(executablePath ? {} : { channel: "chrome" }),
    launchOptions,
    locale: "en-GB",
    // Server v1 serves widget format 1 only (HAK-329): the tests' own API calls say so, as Studio and the display do.
    extraHTTPHeaders: { "X-Haku-Widget-Format": "1" },
  },
})
