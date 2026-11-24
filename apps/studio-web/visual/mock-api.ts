import type { Page, Route } from "@playwright/test"

// A small in-memory Server v1 for visual and flow checks. Responses follow the OpenAPI shapes and
// Problem Details format, so Studio parses them with the real @haku/contracts schemas.

export const NOW = new Date("2026-11-24T14:22:00Z")
const minutesAgo = (m: number) => new Date(NOW.getTime() - m * 60_000).toISOString()

type Role = "owner" | "editor"
const accounts = {
  owner: { id: "00000000-0000-4000-8000-00000000000a", username: "kai", role: "owner" as Role, active: true, oidcLinked: false },
  editor: { id: "00000000-0000-4000-8000-00000000000b", username: "mika", role: "editor" as Role, active: true, oidcLinked: false },
}
const passwords = { kai: "correct horse battery", mika: "staple paper clip" }

export const SPACES = {
  home: { id: "5b0c6a8e-1f2d-4c3b-9a7e-000000000001", name: "Home", archived: false },
  kitchen: { id: "5b0c6a8e-1f2d-4c3b-9a7e-000000000002", name: "Kitchen", archived: false },
  studioFlat: { id: "5b0c6a8e-1f2d-4c3b-9a7e-000000000003", name: "Studio flat", archived: false },
}

export const KITCHEN_PANEL = "0f8e2c1a-7d4b-4e55-9a77-3f1c2b9d6e10"
const REVISION = "9a1f4c2e-5b6d-4e7f-8a9b-0c1d2e3f4a19"

function configuration(orientation: "landscape" | "portrait", pageNames: string[]) {
  const landscape = { cols: 10, rows: 6, widthCssPx: 800, heightCssPx: 480, paddingCssPx: 12, gapCssPx: 8 }
  const portrait = { cols: 6, rows: 10, widthCssPx: 480, heightCssPx: 800, paddingCssPx: 12, gapCssPx: 8 }
  const pages = pageNames.map((name, i) => ({
    id: `page-${i + 1}`,
    name,
    background: null,
    widgets: [],
    layouts: { [orientation]: { type: "grid", placements: [] } },
  }))
  return {
    formatVersion: 1,
    defaultOrientation: orientation,
    profiles: orientation === "landscape" ? { landscape } : { portrait },
    pages,
    pageOrder: pages.map(page => page.id),
    homePageId: pages[0]?.id ?? null,
  }
}

type Display = { id: string; spaceId: string; name: string; activeRevisionId: string | null; lastSeenAt: string | null; archived: boolean }
type Pairing = { id: string; displayId: string; createdAt: string; revokedAt: string | null; lastSeenAt: string }

export type MockOptions = {
  /** Signed in as this role, or signed out. */
  signedIn?: Role | null
  oidcAvailable?: boolean
  /** No displays at all. */
  empty?: boolean
  /** Fail GET …/displays with a 500. */
  failDisplays?: boolean
  /** Fail POST …/pairing-links with a 500. */
  failLink?: boolean
  /** The pairing link redeems after this many pairing polls (null: never). */
  redeemAfterPolls?: number | null
  /** Expiry of new links, in minutes from NOW (negative: already expired). */
  linkExpiresIn?: number
  /** Minutes the server's clock is ahead of NOW (for links created after time passes). */
  clockOffset?: number
  /** Answer the next display list with 401 SESSION_REQUIRED. */
  endSession?: boolean
}

export type MockServer = {
  state: { displays: Display[]; pairings: Record<string, Pairing[]>; signedIn: Role | null; linksCreated: number; polls: number }
  set: (options: Partial<MockOptions>) => void
}

let counter = 0
// Deterministic per test, so links and QR codes are stable across runs.
const uuid = () => `7e57${String(++counter).padStart(4, "0")}-0000-4000-8000-${String(counter).padStart(12, "0")}`

export async function mockHaku(page: Page, initial: MockOptions = {}): Promise<MockServer> {
  counter = 0
  let options: MockOptions = { signedIn: "owner", oidcAvailable: true, redeemAfterPolls: null, linkExpiresIn: 10, ...initial }
  const displays: Display[] = options.empty
    ? []
    : [
        { id: KITCHEN_PANEL, spaceId: SPACES.kitchen.id, name: "Kitchen panel", activeRevisionId: REVISION, lastSeenAt: minutesAgo(0), archived: false },
        { id: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c07", spaceId: SPACES.home.id, name: "Hallway clock", activeRevisionId: "9a1f4c2e-5b6d-4e7f-8a9b-0c1d2e3f4a07", lastSeenAt: minutesAgo(180), archived: false },
        { id: "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d03", spaceId: SPACES.home.id, name: "Bedroom", activeRevisionId: "9a1f4c2e-5b6d-4e7f-8a9b-0c1d2e3f4a03", lastSeenAt: minutesAgo(60 * 26), archived: false },
        { id: "3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e02", spaceId: SPACES.studioFlat.id, name: "Office portrait", activeRevisionId: null, lastSeenAt: null, archived: false },
      ]
  const configs: Record<string, ReturnType<typeof configuration>> = {
    [KITCHEN_PANEL]: configuration("landscape", ["Today", "Lights", "Calendar", "Music"]),
    "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c07": configuration("portrait", ["Clock", "Weather"]),
    "2b3c4d5e-6f7a-4b8c-9d0e-1f2a3b4c5d03": configuration("landscape", ["Night"]),
    "3c4d5e6f-7a8b-4c9d-8e1f-2a3b4c5d6e02": configuration("portrait", ["Desk"]),
  }
  const pairings: Record<string, Pairing[]> = {
    [KITCHEN_PANEL]: [{ id: "c0ffee00-0000-4000-8000-000000000001", displayId: KITCHEN_PANEL, createdAt: "2026-11-12T09:00:00Z", revokedAt: null, lastSeenAt: minutesAgo(0) }],
  }
  const state = { displays, pairings, signedIn: options.signedIn ?? null, linksCreated: 0, polls: 0 }
  let pollsSinceLink = 0
  const visibleSpaces = () => (state.signedIn === "editor" ? [SPACES.home, SPACES.kitchen] : Object.values(SPACES))

  const json = (route: Route, status: number, body: unknown) =>
    route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) })
  const problem = (route: Route, status: number, code: string, title: string, extra: object = {}) =>
    route.fulfill({
      status,
      contentType: "application/problem+json",
      body: JSON.stringify({ type: "about:blank", title, status, code, requestId: "a1b2c3d4-0000-4000-8000-000000000000", ...extra }),
    })

  await page.route("**/health/ready", route => route.fulfill({ status: 200, contentType: "application/json", body: '{"status":"ready"}' }))
  await page.route("https://idp.example/**", route => route.fulfill({ status: 200, contentType: "text/html", body: "<h1>Identity provider</h1>" }))

  await page.route("**/api/v1/**", async route => {
    const request = route.request()
    const url = new URL(request.url())
    const path = url.pathname.replace(/^\/api\/v1/, "")
    const method = request.method()
    const account = state.signedIn ? accounts[state.signedIn] : null

    if (path === "/auth/state") return json(route, 200, { bootstrapRequired: false, oidcAvailable: options.oidcAvailable, account })
    if (path === "/auth/session" && method === "POST") {
      const { username, password } = request.postDataJSON() as { username: string; password: string }
      const role = username === "kai" ? "owner" : username === "mika" ? "editor" : null
      if (!role || passwords[username as keyof typeof passwords] !== password) return problem(route, 401, "INVALID_CREDENTIALS", "Unauthorized")
      state.signedIn = role
      return json(route, 200, accounts[role])
    }
    if (path === "/auth/session" && method === "DELETE") {
      state.signedIn = null
      return route.fulfill({ status: 204 })
    }
    if (path === "/auth/oidc/start") return json(route, 200, { redirectUrl: "https://idp.example/authorize?state=fixture" })

    if (!account) return problem(route, 401, "SESSION_REQUIRED", "Unauthorized")

    if (path === "/spaces" && method === "GET") return json(route, 200, { items: visibleSpaces(), nextCursor: null })

    let match = path.match(/^\/spaces\/([^/]+)\/displays$/)
    if (match) {
      const spaceId = decodeURIComponent(match[1]!)
      if (!visibleSpaces().some(space => space.id === spaceId)) return problem(route, 404, "NOT_FOUND", "Not Found")
      if (method === "GET") {
        if (options.endSession) return problem(route, 401, "SESSION_REQUIRED", "Unauthorized")
        if (options.failDisplays) return problem(route, 500, "INTERNAL", "Internal Server Error")
        return json(route, 200, { items: state.displays.filter(d => d.spaceId === spaceId), nextCursor: null })
      }
      if (method === "POST") {
        if (state.signedIn !== "owner") return problem(route, 403, "FORBIDDEN", "Forbidden")
        const { name } = request.postDataJSON() as { name: string }
        const display: Display = { id: uuid(), spaceId, name, activeRevisionId: null, lastSeenAt: null, archived: false }
        state.displays.push(display)
        configs[display.id] = configuration("landscape", ["Home"])
        return json(route, 201, display)
      }
    }

    match = path.match(/^\/displays\/([^/]+)(\/.*)?$/)
    if (match) {
      const id = decodeURIComponent(match[1]!)
      const rest = match[2] ?? ""
      const display = state.displays.find(d => d.id === id && visibleSpaces().some(space => space.id === d.spaceId))
      if (!display) return problem(route, 404, "NOT_FOUND", "Not Found")
      if (rest === "") return json(route, 200, display)
      if (rest === "/draft") return json(route, 200, { version: 3, configuration: configs[id], activeRevisionId: display.activeRevisionId })
      if (rest.startsWith("/publications/")) {
        return json(route, 200, { id: display.activeRevisionId, displayId: id, publishedAt: "2026-11-21T09:40:00Z", configuration: configs[id] })
      }
      if (rest === "/pairings") {
        if (state.signedIn !== "owner") return problem(route, 403, "FORBIDDEN", "Forbidden")
        state.polls++
        if (state.linksCreated > 0) {
          pollsSinceLink++
          // The display redeems the link: the new pairing replaces any previous one.
          if (options.redeemAfterPolls != null && pollsSinceLink === options.redeemAfterPolls + 1) {
            for (const pairing of state.pairings[id] ?? []) pairing.revokedAt ??= NOW.toISOString()
            ;(state.pairings[id] ??= []).push({ id: uuid(), displayId: id, createdAt: NOW.toISOString(), revokedAt: null, lastSeenAt: NOW.toISOString() })
            display.lastSeenAt = NOW.toISOString()
          }
        }
        return json(route, 200, { items: state.pairings[id] ?? [], nextCursor: null })
      }
      if (rest === "/pairing-links" && method === "POST") {
        if (state.signedIn !== "owner") return problem(route, 403, "FORBIDDEN", "Forbidden")
        if (options.failLink) return problem(route, 500, "INTERNAL", "Internal Server Error")
        state.linksCreated++
        pollsSinceLink = 0
        const launchUrl = `https://haku.example/display/${id}`
        return json(route, 201, {
          launchUrl,
          pairingUrl: `${launchUrl}#pair=7Q4M-NV2K-81XD-QF6T-${state.linksCreated}`,
          expiresAt: new Date(NOW.getTime() + ((options.clockOffset ?? 0) + (options.linkExpiresIn ?? 10)) * 60_000).toISOString(),
        })
      }
    }
    return problem(route, 404, "NOT_FOUND", "Not Found")
  })

  return {
    state,
    set: next => {
      options = { ...options, ...next }
      if (next.signedIn !== undefined) state.signedIn = next.signedIn
    },
  }
}
