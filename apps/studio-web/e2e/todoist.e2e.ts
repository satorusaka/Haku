import { expect, test } from "@playwright/test"
import type { V1Configuration } from "@haku/contracts"
import { addScreen } from "./add-screen.ts"

const origin = process.env.HAKU_E2E_ORIGIN ?? ""
const session = process.env.HAKU_E2E_OWNER_SESSION
const token = process.env.HAKU_E2E_TODOIST_TOKEN

test.skip(!origin || !session || !token, "Use the disposable rehearsal.")

type Task = { id: string; checked: boolean; due: { date: string } | null }

test("Todoist connects with a token, and its tasks are ticked off on the display", async ({ page, browser }, info) => {
  await page.context().addCookies([{ name: "haku_session", value: session!, url: origin, secure: true, httpOnly: true }])
  async function send(method: string, path: string, status: number, data?: unknown) {
    const response = await page.request.fetch(`${origin}/api/v1${path}`, { method, headers: { Origin: origin }, data })
    expect(response.status(), `${method} ${path}: ${await response.text()}`).toBe(status)
    return response.json()
  }
  const inTodoist = async (id: string) => ((await (await page.request.get(`${origin}/__rehearsal/todoist`)).json()) as Task[]).find(task => task.id === id)!

  await page.goto(`${origin}/studio/integrations/new`)
  await page.getByRole("button", { name: "Connect Todoist" }).scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath("add-integration.png") })
  await page.getByRole("button", { name: "Connect Todoist" }).click()
  const form = page.getByRole("dialog")
  const field = form.getByLabel("API token")
  await expect(form.getByRole("link", { name: /API token|Create|Get/ })).toHaveAttribute("href", "https://app.todoist.com/app/settings/integrations/developer")
  await field.fill("not-the-token")
  await form.getByRole("button", { name: /^(Connect|Add)/ }).click()
  await expect(form).toContainText("Todoist doesn’t accept this API token.")
  await page.screenshot({ path: info.outputPath("wrong-token.png") })
  await field.fill(token!)
  await form.getByRole("button", { name: /^(Connect|Add)/ }).click()
  await page.getByRole("dialog", { name: "Integration added" }).getByRole("link", { name: "Open integration" }).click()

  const { items: connections } = await send("GET", "/integrations", 200)
  const connection = connections.find((item: { name: string }) => item.name === "Todoist").id as string
  await expect.poll(async () => (await send("GET", `/integrations/${connection}`, 200)).status).toBe("ready")
  await page.waitForLoadState("networkidle")
  await page.screenshot({ path: info.outputPath("connected.png") })
  const { items: resources } = await send("GET", `/integrations/${connection}/resources`, 200)
  expect(resources.map((item: { label: string }) => item.label).sort()).toEqual(["All tasks", "Groceries", "Home", "Inbox"])
  const list = (label: string) => resources.find((item: { label: string }) => item.label === label).id as string

  const { items: spaces } = await send("GET", "/spaces", 200)
  const space = spaces.find((item: { name: string }) => item.name === "Home")
  const { items: catalog } = await send("GET", "/widgets?limit=1000", 200)
  const widget = (key: string) => catalog.find((item: { key: string }) => item.key === key).id as string
  const { id } = await send("POST", `/spaces/${space.id}/displays`, 201, { name: "Todoist lists", screen: { widthCssPx: 1280, heightCssPx: 800 } })
  const { version, configuration } = await send("GET", `/displays/${id}/draft`, 200) as { version: number; configuration: V1Configuration }
  const home = configuration.pages[0]!
  const toDo = crypto.randomUUID(), shopping = crypto.randomUUID()
  home.widgets.push(
    { id: toDo, definitionId: widget("haku.to-do"), settings: { finished: true }, bindings: { lists: [list("Inbox"), list("Home")] } },
    { id: shopping, definitionId: widget("haku.shopping"), settings: {}, bindings: { lists: [list("Groceries")] } },
  )
  home.layouts.landscape!.placements.push({ instanceId: toDo, col: 0, row: 0, cols: 4, rows: 4 }, { instanceId: shopping, col: 4, row: 0, cols: 4, rows: 4 })
  const saved = await send("PUT", `/displays/${id}/draft`, 200, { expectedVersion: version, configuration })
  await send("POST", `/displays/${id}/publications`, 201, { expectedVersion: saved.version, expectedRevisionId: null })

  const kiosk = await browser.newContext({ ignoreHTTPSErrors: true, viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 })
  try {
    const display = await kiosk.newPage()
    await addScreen(page, display, id, origin)
    const tasks = display.getByRole("article").first()
    const task = (text: string) => tasks.getByRole("switch").filter({ hasText: text })
    await expect(tasks).toContainText(/4\s*left/)
    await expect(task("Take out the recycling")).toBeVisible()
    await expect(tasks.getByText("Renew the library books")).toHaveCount(0)
    await display.screenshot({ path: info.outputPath("to-do.png") })

    // A task of one date stays finished. A repeating one goes on tomorrow, and today's stays ticked.
    await task("Take out the recycling").click()
    await task("Water the balcony plants").click()
    await expect.poll(async () => (await inTodoist("bins")).checked).toBe(true)
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10)
    await expect.poll(async () => (await inTodoist("plants")).due!.date).toBe(tomorrow)
    await expect(tasks).toContainText(/2\s*left/)
    await expect(task("Water the balcony plants")).toHaveAttribute("aria-checked", "true")
    await display.waitForTimeout(3000)
    await display.screenshot({ path: info.outputPath("to-do-ticked.png") })

    // Taken back: today's date again, and still one row.
    await task("Water the balcony plants").click()
    await expect.poll(async () => (await inTodoist("plants")).due!.date).not.toBe(tomorrow)
    await expect(task("Water the balcony plants")).toHaveAttribute("aria-checked", "false")
    await expect(task("Water the balcony plants")).toHaveCount(1)

    const pills = display.getByRole("article").nth(1)
    await pills.getByRole("switch").filter({ hasText: "Spinach" }).click()
    await expect(pills).toContainText(/5\s*left/)
    await expect.poll(async () => (await inTodoist("food2")).checked).toBe(true)
    await display.waitForTimeout(3000)
    await display.screenshot({ path: info.outputPath("to-do-after.png") })
  } finally {
    await kiosk.close()
    await page.request.fetch(`${origin}/api/v1/integrations/${connection}`, { method: "DELETE", headers: { Origin: origin } })
  }
})
