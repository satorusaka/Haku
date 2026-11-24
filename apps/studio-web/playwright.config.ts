import { defineConfig } from "@playwright/test"

// Uses the installed Google Chrome (or HAKU_CHROMIUM) so no browser download is needed.
const executablePath = process.env.HAKU_CHROMIUM
const port = 5175

export default defineConfig({
  testDir: "./visual",
  testMatch: "**/*.visual.ts",
  snapshotPathTemplate: "{testDir}/__screenshots__/{testFilePath}/{arg}-{projectName}{ext}",
  fullyParallel: true,
  reporter: [["list"]],
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.01, animations: "disabled" } },
  use: {
    // Production build under the real /studio/ base. Tests use relative paths ("__kit"), not "/__kit".
    baseURL: `http://127.0.0.1:${port}/studio/`,
    ...(executablePath ? { launchOptions: { executablePath } } : { channel: "chrome" }),
    reducedMotion: "reduce",
  },
  projects: [
    { name: "desktop-1440", use: { viewport: { width: 1440, height: 900 } } },
    { name: "tablet-768", use: { viewport: { width: 768, height: 1024 } } },
    { name: "phone-390", use: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
  ],
  webServer: [{
    // A kit-enabled production build: deterministic, with no dev-time dependency re-optimisation.
    command: `vite build --mode visual --logLevel warn && vite preview --outDir dist-visual --host 127.0.0.1 --port ${port} --strictPort`,
    url: `http://127.0.0.1:${port}/studio/__kit`,
    reuseExistingServer: false,
    timeout: 120_000,
  }, {
    command: "npm run build --workspace @haku/display && vite preview ../display --base /display/ --host 127.0.0.1 --port 5177 --strictPort",
    url: "http://127.0.0.1:5177/display/fixture",
    reuseExistingServer: false,
  }],
})
