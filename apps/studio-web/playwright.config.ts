import { defineConfig } from "@playwright/test"

// Visual checks for every new screen at 1440 and 390, in dark and light.
// Uses the installed Google Chrome (or HAKU_CHROMIUM) so no browser download is needed.
const executablePath = process.env.HAKU_CHROMIUM
const port = Number(process.env.HAKU_VISUAL_PORT ?? 5195)

export default defineConfig({
  testDir: "./visual",
  testMatch: "**/*.visual.ts",
  snapshotPathTemplate: "{testDir}/__screenshots__/{testFilePath}/{arg}-{projectName}{ext}",
  fullyParallel: true,
  reporter: [["list"]],
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.002, animations: "disabled" } },
  use: {
    // Production build under the real /studio/ base. Tests use relative paths ("__kit"), not "/__kit".
    baseURL: `http://127.0.0.1:${port}/studio/`,
    ...(executablePath ? { launchOptions: { executablePath } } : { channel: "chrome" }),
    reducedMotion: "reduce",
    locale: "en-GB",
    timezoneId: "UTC",
  },
  projects: [
    { name: "desktop-1440", use: { viewport: { width: 1440, height: 900 } } },
    // Shell and page templates are also checked at 768 (tests tagged @tablet).
    { name: "tablet-768", grep: /@tablet/, use: { viewport: { width: 768, height: 1024 }, hasTouch: true } },
    { name: "phone-390", use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  ],
  webServer: {
    // A kit-enabled production build: deterministic, with no dev-time dependency re-optimisation.
    command: `npx vite build --logLevel warn && npx vite preview --host 127.0.0.1 --port ${port} --strictPort`,
    env: { VITE_HAKU_KIT: "1", HAKU_STUDIO_OUT_DIR: "dist-visual" },
    url: `http://127.0.0.1:${port}/studio/__kit`,
    reuseExistingServer: false,
    timeout: 120_000,
  },
})
