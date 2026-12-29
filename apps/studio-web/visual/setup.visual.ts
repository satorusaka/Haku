import { expect, test, type Page } from "@playwright/test"
import { integrationProviders } from "./integration-providers"

const extensions = ["Immich", "Bus arrivals", "Metrics", "Transit"].map((title, index) => ({
  id: `00000000-0000-4000-8000-00000000000${index + 1}`,
  manifest: { id: `com.example.extension-${index}`, title, description: "Shown on your displays, from a server at home.", runtime: {} },
}))

/** A new household on the step that connects integrations. */
async function mockSetup(page: Page) {
  const owner = { id: "00000000-0000-4000-8000-000000000010", username: "kai", role: "owner", active: true, oidcLinked: false }
  await page.route("**/health/ready", route => route.fulfill({ status: 200 }))
  await page.route("**/api/v1/**", route => {
    const path = new URL(route.request().url()).pathname.replace(/^\/api\/v1/, "")
    const ok = (json: unknown) => route.fulfill({ json })
    if (path === "/auth/state") return ok({ bootstrapRequired: false, setupOpen: true, encrypted: true, account: owner, oidcAvailable: false, oidcOnly: false })
    if (path === "/integration-providers") return ok(integrationProviders(extensions))
    if (path === "/spaces" || path === "/integrations") return ok({ items: [], nextCursor: null })
    return route.fulfill({ status: 404, contentType: "application/problem+json", body: JSON.stringify({ type: "about:blank", title: "Not found", status: 404, code: "NOT_FOUND" }) })
  })
}

test("a list taller than the window scrolls to its last row", async ({ page }) => {
  await page.setViewportSize({ width: page.viewportSize()!.width, height: 480 })
  await mockSetup(page)
  await page.goto("setup/connect")
  const last = page.getByRole("button", { name: "Browse" })
  await expect(last).toBeAttached()
  await expect(last).not.toBeInViewport({ ratio: 1 })
  const list = page.getByRole("heading", { name: "What should Haku show?" }).locator("xpath=../..")
  await list.evaluate(element => { element.scrollTop = element.scrollHeight })
  await expect(last).toBeInViewport({ ratio: 1 })
})
