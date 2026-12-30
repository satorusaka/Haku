import { expect, test, type Page } from "@playwright/test"

const release = (version: string, notes: string[], moreNotes = 0) => ({
  version, publishedAt: "2026-12-18T04:00:00Z", url: `https://github.com/satorusaka/Haku/releases/tag/v${version}`, notes, moreNotes,
})
const running = release("0.2.0", ["Guided first-time setup", "Displays page as a grid", "Overview in ruled sections", "Chart widgets"])
const server = {
  address: "haku.home.arpa", startedAt: "2026-12-19T12:14:00Z", commit: "f9ebfb8c0ffee" as string | null, builtAt: "2026-12-18T04:00:00Z" as string | null,
  database: "PostgreSQL 18.7 · schema 112", platform: "Linux · x86_64",
}

async function mockAbout(page: Page, { role = "owner", version = "v0.2.0", releases = { status: "current", running, latest: running } as unknown, build = server } = {}) {
  await page.clock.setFixedTime("2026-12-22T01:00:00Z")
  const list = (items: unknown[]) => ({ items, nextCursor: null })
  const account = { id: "00000000-0000-4000-8000-000000000001", username: "kai", role, active: true, oidcLinked: false }
  await page.route("**/health/ready", route => route.fulfill({ status: 200 }))
  await page.route("**/api/v1/**", route => {
    const path = new URL(route.request().url()).pathname.replace(/^\/api\/v1/, "")
    const answers: Record<string, unknown> = {
      "/auth/state": { bootstrapRequired: false, setupOpen: false, encrypted: true, account, oidcAvailable: false, oidcOnly: false },
      "/about": { version, server: role === "owner" ? build : null }, "/about/releases": releases,
      "/spaces": list([]), "/integrations": list([]), "/accounts": list([account]), "/notifications": { items: [], unreadCount: 0, readThrough: null },
    }
    return path in answers && answers[path] ? route.fulfill({ json: answers[path] })
      : route.fulfill({ status: 503, contentType: "application/problem+json", body: JSON.stringify({ type: "about:blank", title: "Unavailable", status: 503, code: "UNAVAILABLE" }) })
  })
}

test.use({ locale: "en-GB", timezoneId: "Asia/Singapore" })
const status = (page: Page) => page.getByRole("region", { name: "Version" }).getByRole("status").first()

const reportForm = async (page: Page) =>
  new URL((await page.getByRole("link", { name: "Report a problem" }).getAttribute("href"))!).searchParams

test("About shows the version, its notes, the server and links", async ({ page, context }, info) => {
  await mockAbout(page)
  await page.goto("about")
  await expect(page.getByText("0.2.0", { exact: true })).toBeVisible()
  await expect(status(page)).toHaveText("Up to date")
  await expect(page.getByRole("region", { name: "What’s new" }).getByRole("listitem")).toHaveCount(5)
  await expect(page.getByRole("region", { name: "Server" })).toContainText("19 Dec")
  await expect(page.getByRole("region", { name: "Server" })).toContainText("f9ebfb8")
  await expect(page.getByRole("region", { name: "Server" })).toContainText("schema 112")
  const more = page.getByRole("navigation", { name: "More about Haku" })
  await expect(more.getByRole("link")).toHaveCount(5)
  await expect(more.getByRole("link", { name: "Library licences" })).toHaveAttribute("href", "/studio/LIBRARY_LICENSES.md")
  expect(await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth)).toBe(false)

  // Copied for a public issue, so without the address.
  await context.grantPermissions(["clipboard-read", "clipboard-write"])
  await page.getByRole("button", { name: "Copy details" }).click()
  await expect(page.getByRole("button", { name: "Copied" })).toBeVisible()
  const copied = await page.evaluate(() => navigator.clipboard.readText())
  expect(copied).toContain("Haku: v0.2.0\n")
  expect(copied).toContain("Commit: f9ebfb8")
  expect(copied).not.toContain("home.arpa")
  await expect(page.getByRole("link", { name: "Download logs" })).toHaveAttribute("href", "/api/v1/owner/logs")

  const form = await reportForm(page)
  expect(form.get("template")).toBe("bug.yml")
  expect(form.get("version")).toBe("v0.2.0")
  expect(`Haku: v0.2.0\n${form.get("server")}`).toBe(copied)
  expect(form.get("device")).toMatch(/^Studio in \S.* on \S/)

  if (info.project.name !== "desktop-1440") await page.getByRole("button", { name: "Open navigation" }).click()
  await expect(page.getByRole("link", { name: "About", exact: true })).toHaveAttribute("aria-current", "page")
})

test("a release with more notes than fit links to the rest", async ({ page }, info) => {
  const notes = ["Release notes before you update", "Discover", "Extension pages", "For extension developers", "New widgets", "Haku status"]
  const long = release("0.2.0", notes, 3)
  await mockAbout(page, { releases: { status: "current", running: long, latest: long } })
  await page.goto("about")
  const news = page.getByRole("region", { name: "What’s new" })
  await expect(news.getByRole("listitem")).toHaveCount(7)
  await expect(news.getByRole("link", { name: "3 more in the release notes" })).toHaveAttribute("href", /releases\/tag\/v0\.2\.0$/)
  await page.screenshot({ path: info.outputPath("more-notes.png"), fullPage: true })
})

test("a newer release is marked in the sidebar and linked", async ({ page }, info) => {
  await mockAbout(page, { releases: { status: "available", running, latest: release("0.3.0", []) } })
  await page.goto("about")
  await expect(status(page)).toHaveText("0.3.0 is available")
  await expect(page.getByRole("link", { name: "See what’s new" })).toHaveAttribute("href", /releases\/tag\/v0\.3\.0$/)
  await expect(page.getByRole("region", { name: "What’s new" })).toContainText("Version 0.2.0")
  if (info.project.name !== "desktop-1440") await page.getByRole("button", { name: "Open navigation" }).click()
  await expect(page.getByRole("link", { name: "About Update" })).toBeVisible()
})

test("a source build shows the latest release, and leaves out what it wasn't built with", async ({ page }) => {
  await mockAbout(page, { version: "dev", build: { ...server, commit: null, builtAt: null }, releases: { status: "source", running: null, latest: release("0.1.0-preview.1", []) } })
  await page.goto("about")
  await expect(status(page)).toHaveText("Built from source")
  await expect(page.getByRole("region", { name: "Latest release" })).toContainText("Version 0.1.0-preview.1 · 18 Dec")
  await expect(page.getByRole("region", { name: "Server" }).getByRole("term")).toHaveText(["Address", "Running since", "Database", "Runs on"])
})

test("an Editor sees the version without the server, also when GitHub can't be read", async ({ page }) => {
  await mockAbout(page, { role: "editor", releases: { status: "unknown", running: null, latest: null } })
  await page.goto("about")
  await expect(status(page)).toHaveText("Couldn’t check for updates")
  await expect(page.getByText("0.2.0", { exact: true })).toBeVisible()
  await expect(page.getByRole("region", { name: "Server" })).toHaveCount(0)
  await expect(page.getByRole("link", { name: "Download logs" })).toHaveCount(0)
  const form = await reportForm(page)
  expect(form.get("version")).toBe("v0.2.0")
  expect(form.has("server")).toBe(false)
  await expect(page.getByRole("region", { name: "What’s new" })).toHaveCount(0)
})
