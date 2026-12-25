import { expect, test, type Page } from "@playwright/test"
import { mockStudio, studioPaths } from "./mock-studio"

// Every page shows its own shape while it loads (HAK-662): what's drawn first stays where it is when the content arrives.
test.use({ locale: "en-GB", timezoneId: "Asia/Singapore" })

type Box = { what: string; top: number; left: number; height?: number }

/** Where each label is, and the first rows of lists and tables. */
const boxes = (page: Page) => page.evaluate(() => {
  const main = document.querySelector("main")!
  const found: Box[] = []
  const add = (what: string, rect: DOMRect, height?: number) => { if (rect.width > 1 && rect.height > 1) found.push({ what, top: Math.round(rect.top + scrollY), left: Math.round(rect.left), ...height !== undefined && { height } }) }
  const words = document.createTreeWalker(main, NodeFilter.SHOW_TEXT)
  for (let node = words.nextNode(); node; node = words.nextNode()) {
    const text = node.textContent!.trim()
    if (!text || node.parentElement!.closest(".sr-only, [role=menu], style, [data-page-miniature]")) continue
    const range = document.createRange()
    range.selectNodeContents(node)
    add(text, range.getBoundingClientRect())
  }
  main.querySelectorAll("tbody tr:first-child").forEach(row => { const rect = row.getBoundingClientRect(); add("first table row", rect, Math.round(rect.height)) })
  type Box = { what: string; top: number; left: number; height?: number }
  return found
})

/** What comes after content whose length can't be known, such as release notes or a date. */
const follows: Record<string, string[]> = { extension: ["Access"], updates: ["Check now"] }

/** What's in both, in the same order of appearance, and how far each moved. */
function moved(before: Box[], after: Box[]) {
  const count = (list: Box[], what: string) => list.filter(box => box.what === what).length
  return before.filter(box => count(before, box.what) === 1 && count(after, box.what) === 1).flatMap(box => {
    const now = after.find(item => item.what === box.what)!
    const off = [now.top - box.top, now.left - box.left, (now.height ?? 0) - (box.height ?? 0)]
    return off.some(value => Math.abs(value) > 1) ? [`${box.what}: ${off.join(", ")}`] : []
  })
}

for (const [name, path] of Object.entries(studioPaths)) {
  test(`${name} keeps its place while its data loads`, async ({ page }, info) => {
    const studio = await mockStudio(page)
    studio.hold()
    await page.goto(path)
    const loading = page.locator("main").getByRole("status").filter({ hasText: /^Loading / }).first()
    await expect(loading).toBeVisible()
    await page.waitForTimeout(500)
    const before = await boxes(page)
    const folder = process.env.HAKU_REVIEW_SHOTS
    if (folder) await page.screenshot({ path: `${folder}/${name}-${info.project.name}-1-loading.png` })
    studio.release()
    await expect(page.locator("main").getByRole("status").filter({ hasText: /^Loading / })).toHaveCount(0)
    await page.waitForTimeout(300)
    if (folder) await page.screenshot({ path: `${folder}/${name}-${info.project.name}-2-loaded.png` })
    const after = await boxes(page)
    expect(before.length).toBeGreaterThan(0)
    expect(moved(before.filter(box => !follows[name]?.includes(box.what)), after), [...studio.unanswered].join(" ")).toEqual([])
  })
}

// A page's code comes the first time it's opened. The wait for it looks the same as the wait for the page's data after it.
test("a page whose code is on its way shows its own placeholders at once", async ({ page }, info) => {
  test.skip(info.project.name !== "desktop-1440", "The sidebar is a sheet below 1024 px.")
  const studio = await mockStudio(page)
  // Held from the start, because Studio downloads the other pages once it has nothing better to do.
  let letCodeThrough = () => {}
  const code = new Promise<void>(resolve => { letCodeThrough = resolve })
  await page.route(/\/assets\/(spaces|people|activity|display-fleet)-[^/]+\.js$/, async route => { await code; await route.continue() })
  await page.goto("overview")
  const main = page.locator("main"), nav = page.getByRole("navigation", { name: "Main" })
  await expect(nav.getByRole("link", { name: "Displays" })).toBeVisible()
  for (const name of ["Spaces", "People", "Activity", "Displays"]) {
    await nav.getByRole("link", { name }).click()
    await expect(main.getByRole("heading", { level: 1 })).toHaveText(name)
    await expect(main.getByRole("status").filter({ hasText: /^Loading / }).first()).toBeAttached()
  }
  studio.hold()
  const before = await boxes(page)
  letCodeThrough()
  await page.waitForTimeout(500)
  expect(moved(before, await boxes(page))).toEqual([])
  studio.release()
  await expect(main.getByText("Kitchen panel")).toBeVisible()
})
