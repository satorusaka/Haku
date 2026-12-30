import { RequestError } from "@haku/browser"
import { describe, expect, it } from "vitest"

import { fieldIssues, gitHubLimit, isUnauthorized, problemMessage } from "@/api/errors"
import { describeConfiguration } from "@/lib/display-profile"

const problem = (status: number, code: string, extra = {}) => new RequestError(status, { code, message: "Conflict", ...extra })

describe("problemMessage", () => {
  it("never shows the server's generic title", () => {
    expect(problemMessage(problem(401, "INVALID_CREDENTIALS"), "sign-in")).toBe(
      "That username and password don’t match. Check them and try again."
    )
    expect(problemMessage(problem(429, "TRY_LATER"), "sign-in")).toMatch(/Wait a minute/)
    expect(problemMessage(problem(500, "INTERNAL"), "pairing-link")).toBe("Haku couldn’t create a pairing link. Try again.")
    expect(problemMessage(problem(426, "INCOMPATIBLE_SERVER"))).toMatch(/Reload the page/)
  })

  it("says when GitHub takes requests again instead of calling it an outage", () => {
    const retryAt = new Date(2026, 11, 17, 10, 23).toISOString()
    const time = new Date(retryAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    expect(problemMessage(problem(429, "GITHUB_RATE_LIMITED", { retryAt }))).toBe(
      `GitHub has had too many requests from your network. Installed extensions keep working; try again after ${time}.`
    )
    expect(problemMessage(problem(429, "GITHUB_RATE_LIMITED"))).toMatch(/try again later\.$/)
    expect(problemMessage(problem(429, "GITHUB_RATE_LIMITED", { githubConnected: false }))).toMatch(/Connecting a GitHub account under Sources raises the limit\.$/)
  })

  it("picks out GitHub's limit with its time and whether an account was used", () => {
    const retryAt = new Date(2026, 11, 17, 10, 23).toISOString()
    const time = new Date(retryAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })
    expect(gitHubLimit(problem(429, "GITHUB_RATE_LIMITED", { retryAt, githubConnected: false }))).toEqual({ time, connected: false })
    expect(gitHubLimit(problem(429, "GITHUB_RATE_LIMITED", { githubConnected: true }))).toEqual({ time: undefined, connected: true })
    expect(gitHubLimit(problem(503, "EXTENSION_CATALOG_UNAVAILABLE"))).toBeUndefined()
  })

  it("explains a display too large to publish", () => {
    expect(problemMessage(problem(422, "PUBLICATION_TOO_LARGE", { message: "Unprocessable Content" }))).toBe(
      "This display holds more than Haku can send to it. Remove some widgets or pages, then publish again."
    )
  })

  it("names the code instead of showing an HTTP status title", () => {
    expect(problemMessage(problem(422, "SOMETHING_NEW", { message: "Unprocessable Content" }))).toBe(
      "Haku couldn’t complete the request (SOMETHING_NEW). Try again, or reload the page if it keeps happening."
    )
    expect(problemMessage(problem(400, "LEGACY", { message: "The page name is taken." }))).toBe("The page name is taken.")
  })

  it("explains network failures", () => {
    expect(problemMessage(new TypeError("Failed to fetch"))).toBe("Can’t reach Haku. Check the connection and try again.")
  })

  it("treats a wrong password as a form error, not an ended session", () => {
    expect(isUnauthorized(problem(401, "INVALID_CREDENTIALS"))).toBe(false)
    expect(isUnauthorized(problem(401, "SESSION_REQUIRED"))).toBe(true)
  })

  it("maps field issues by their last JSON-pointer segment", () => {
    const error = problem(422, "INVALID_INPUT", { issues: [{ path: "/name", code: "too_big", message: "Use 120 characters or fewer." }] })
    expect(fieldIssues(error)).toEqual({ name: "Use 120 characters or fewer." })
  })
})

describe("describeConfiguration", () => {
  const base = {
    formatVersion: 1 as const,
    defaultOrientation: "landscape" as const,
    profiles: { landscape: { cols: 10, rows: 6, widthCssPx: 800, heightCssPx: 480, paddingCssPx: 12, gapCssPx: 8 } },
    pages: [
      { id: "a", name: "Today", background: null, widgets: [], layouts: {} },
      { id: "b", name: "Lights", background: null, widgets: [], layouts: {} },
    ],
    pageOrder: ["a", "b"],
    homePageId: "a",
  }

  it("describes the profile from the contract's grid (12 px padding, 8 px gaps)", () => {
    const facts = describeConfiguration(base)
    expect(facts.size).toBe("800 × 480")
    expect(facts.grid).toBe("10 × 6")
    expect(facts.profileLine).toBe("800 × 480 · landscape · 10 × 6")
    expect(facts.pagesLine).toBe("2 pages · Home is Today")
  })

  it("names both orientations when the display enables them (ADR-019)", () => {
    const both = describeConfiguration({
      ...base,
      profiles: { ...base.profiles, portrait: { cols: 6, rows: 10, widthCssPx: 480, heightCssPx: 800, paddingCssPx: 12, gapCssPx: 8 } },
    })
    expect(both.orientationLabel).toBe("Landscape + Portrait")
  })
})
