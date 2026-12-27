import { useEffect, useRef, useSyncExternalStore } from "react"
import type { QueryClient, QueryKey } from "@tanstack/react-query"
import { v1StudioSilenceMs, v1StudioStreamSchema, v1StudioSubprotocol, v1StudioWatchMax, type V1StudioChange, type V1StudioResourceValues } from "@haku/contracts"
import { keys } from "@/api/queries"
import { endSession } from "@/api/query-client"

// Studio's live connection (HAK-425, doc 00 in P-HAK-16). The server says what changed and Studio refetches the
// queries that show it, so the REST routes stay the only source of data. One connection per tab, opened by AuthGate.

export type StudioStreamState = "connecting" | "live" | "offline" | "replaced"

/** Close codes the server uses: the session ended, or a newer tab of the same session took this one's place. */
const closeCodes = { sessionEnded: 4401, replaced: 4409 } as const
const backoffMs = { first: 1_000, max: 30_000 }

let state: StudioStreamState = "connecting"
const listeners = new Set<() => void>()
function setState(next: StudioStreamState) {
  if (state === next) return
  state = next
  listeners.forEach(listener => listener())
}

/** Whether the live connection is up. Studio's slow polls keep things moving while it isn't. */
export function useStudioStreamState() {
  return useSyncExternalStore(listener => {
    listeners.add(listener)
    return () => { listeners.delete(listener) }
  }, () => state)
}

/** What a Space's editor preview shows: GET /spaces/:id/resources?values=true. Pushed values patch it. */
export const spaceValuesKey = (spaceId: string) => ["spaces", spaceId, "resources", "values"] as const

// The Spaces whose values this tab shows now, from every mounted useWatchSpaceValues (HAK-426). The server sends
// values only for these, so idle tabs get none.
const watchers = new Map<symbol, readonly string[]>()
const watchListeners = new Set<() => void>()
function watchedSpaces() {
  return [...new Set([...watchers.values()].flat())].sort().slice(0, v1StudioWatchMax)
}

/** Ask for live values of these Spaces while the calling component is mounted. */
export function useWatchSpaceValues(spaceIds: readonly (string | undefined)[]) {
  const list = spaceIds.filter((id): id is string => Boolean(id)).sort().join(",")
  useEffect(() => {
    if (!list) return
    const token = Symbol("watch")
    watchers.set(token, list.split(","))
    watchListeners.forEach(listener => listener())
    return () => {
      watchers.delete(token)
      watchListeners.forEach(listener => listener())
    }
  }, [list])
}

/** A change this tab heard, or a fresh connection after which anything may have changed. */
export type StudioStreamEvent = { type: "changed"; changes: V1StudioChange[] } | { type: "sync" }
const eventListeners = new Set<(event: StudioStreamEvent) => void>()

/** Hear the stream's changes directly, for state Studio keeps outside the query cache (the editor's draft). */
export function useStudioStreamEvents(listener: (event: StudioStreamEvent) => void) {
  const latest = useRef(listener)
  latest.current = listener
  useEffect(() => {
    const forward = (event: StudioStreamEvent) => latest.current(event)
    eventListeners.add(forward)
    return () => { eventListeners.delete(forward) }
  }, [])
}

type SpaceResource = { id: string; availability: string; values?: Record<string, unknown> }

/** Patches a Space's cached values with pushed ones. A resource Studio doesn't have yet means reading the list again. */
export function applyValues(client: QueryClient, spaceId: string, resources: V1StudioResourceValues[]) {
  let missing = false
  client.setQueryData<SpaceResource[]>(spaceValuesKey(spaceId), list => {
    if (!list) return list
    const byId = new Map(resources.map(item => [item.id, item]))
    const known = new Set(list.map(item => item.id))
    missing = resources.some(item => !known.has(item.id))
    return list.map(item => {
      const next = byId.get(item.id)
      return next ? { ...item, availability: next.availability, values: next.values } : item
    })
  })
  if (missing) void client.invalidateQueries({ queryKey: spaceValuesKey(spaceId), exact: true })
  // Now showing on the display card and the Overview's wall: their snapshots carry the same values.
  void client.invalidateQueries({
    predicate: query => query.queryKey[0] === "overview" && query.queryKey[1] === "live" && query.meta?.spaceId === spaceId,
  })
}

const startsWith = (key: QueryKey, prefix: readonly unknown[]) => prefix.every((part, index) => key[index] === part)

/** The queries a change touches. Keys follow api/queries.ts and the feature files that own them. */
export function queriesFor(change: V1StudioChange): ((key: QueryKey) => boolean)[] {
  const ids = change.ids
  const each = (key: (id: string) => readonly unknown[]) => ids.length
    ? ids.map(id => (queryKey: QueryKey) => startsWith(queryKey, key(id)))
    : null
  switch (change.topic) {
    case "activity":
      return [key => startsWith(key, ["owner", "activity"]), key => startsWith(key, ["overview", "activity"])]
    case "displayRequests":
      return [key => startsWith(key, keys.displayRequests)]
    case "notifications":
      return [key => startsWith(key, keys.notifications)]
    case "screen":
      // The screen card, Now showing (what the screen shows) and the Overview's counts.
      return [
        ...each(keys.screen) ?? [(key: QueryKey) => key[0] === "displays" && key[2] === "screen"],
        ...ids.length ? ids.map(id => (key: QueryKey) => startsWith(key, ["overview", "live", id])) : [(key: QueryKey) => startsWith(key, ["overview", "live"])],
        overviewSummary,
      ]
    case "display":
      // The display itself, its draft, settings and pairings, and the lists that show its name. Calibrating changes the
      // draft too. An open editor keeps its unsaved changes outside the query cache.
      return [
        ...(ids.length
          ? ids.flatMap(id => [
            (key: QueryKey) => key.length === 2 && startsWith(key, keys.display(id)),
            (key: QueryKey) => startsWith(key, keys.draft(id)),
            (key: QueryKey) => startsWith(key, keys.settings(id)),
            (key: QueryKey) => startsWith(key, keys.pairings(id)),
          ])
          : [(key: QueryKey) => key[0] === "displays" && key.length === 2]),
        key => key[0] === "spaces" && key[2] === "displays",
      ]
    case "displays":
      return [key => key[0] === "spaces" && key[2] === "displays", spacesList]
    case "space":
      // The Spaces list and the pages named after a Space. Its members are people's, its displays have their own topic.
      return [spacesList]
    case "integration":
      // Connections, their resources, settings and write impact. Not a setting's search results: those ask the
      // provider, and come back when the Owner types again.
      return [
        ...(ids.length
          ? ids.map(id => (key: QueryKey) => startsWith(key, ["integrations", id]) && key[2] !== "setting-options")
          : [(key: QueryKey) => key[0] === "integrations" && key[2] !== "setting-options"]),
        key => key.length === 1 && key[0] === "integrations",
        // The Overview's connection counts.
        overviewSummary,
      ]
    case "resources":
      // What a Space's pickers and the editor's preview can show.
      // A connection adding or retiring a calendar, weather source or player can change the household's defaults.
      return [key => key[0] === "spaces" && key[2] === "resources", key => startsWith(key, keys.widgetIntegrations), key => startsWith(key, keys.householdDefaults)]
    case "people":
      return [key => startsWith(key, ["accounts"]), key => startsWith(key, ["invitations"]), key => startsWith(key, ["space-members"])]
    case "household":
      return [key => startsWith(key, keys.household)]
    case "extensions":
      // Installed extensions, their update state and the household's update rule. An activation also changes the
      // editor's widget catalog.
      // Release lists too, which the server keeps. Not the catalog: that can wait for GitHub.
      return [
        key => startsWith(key, ["extensions", "installed"]),
        key => startsWith(key, ["extensions", "releases"]),
        key => startsWith(key, ["extensions", "computers"]),
        key => startsWith(key, ["extensions", "update-policy"]),
        key => startsWith(key, ["editor", "widgets"]),
      ]
  }
}

const spacesList = (key: QueryKey) => key.length === 1 && key[0] === "spaces"
/** The Overview's summary for a time range: ["overview", range]. Not its activity or its Now showing. */
const overviewSummary = (key: QueryKey) => key[0] === "overview" && key.length === 2 && key[1] !== "activity"

/**
 * Reads the matching queries again. A query's very first read can't be restarted, and it may have read before the
 * change was there, so that one is read again once it is done. */
export function refreshQueries(client: QueryClient, matches: (key: QueryKey) => boolean = () => true) {
  const first = client.getQueryCache().findAll({ fetchStatus: "fetching", predicate: query => query.state.data === undefined && matches(query.queryKey) })
  void client.invalidateQueries({ predicate: query => matches(query.queryKey) })
  for (const query of first) {
    // Joins the read already under way.
    void query.fetch().catch(() => undefined).then(() => client.invalidateQueries({ queryKey: query.queryKey, exact: true }))
  }
}

function invalidate(client: QueryClient, changes: V1StudioChange[]) {
  eventListeners.forEach(listener => listener({ type: "changed", changes }))
  const matchers = changes.flatMap(queriesFor)
  if (!matchers.length) return
  refreshQueries(client, key => matchers.some(matches => matches(key)))
}

/** Opens the connection and keeps it open until the returned function is called. */
export function connectStudioStream(client: QueryClient) {
  let socket: WebSocket | undefined
  let stopped = false
  let attempt = 0
  let connections = 0
  let lastSeq = 0
  let retry: ReturnType<typeof setTimeout> | undefined
  let silence: ReturnType<typeof setTimeout> | undefined

  // A new connection watches nothing until Studio says otherwise.
  const watchingNothing = JSON.stringify({ type: "watch", spaceIds: [] })
  let sentWatch = watchingNothing
  function sendWatch() {
    const spaceIds = watchedSpaces()
    const text = JSON.stringify({ type: "watch", spaceIds })
    if (!socket || socket.readyState !== WebSocket.OPEN || state !== "live" || text === sentWatch) return
    sentWatch = text
    socket.send(text)
  }
  watchListeners.add(sendWatch)

  function watch() {
    clearTimeout(silence)
    silence = setTimeout(() => socket?.close(), v1StudioSilenceMs)
  }

  function reconnect() {
    if (stopped) return
    const delay = Math.min(backoffMs.max, backoffMs.first * 2 ** attempt)
    attempt++
    retry = setTimeout(open, delay / 2 + Math.random() * delay / 2)
  }

  function open() {
    if (stopped) return
    const url = new URL("/api/v1/studio/stream", window.location.href)
    url.protocol = url.protocol === "https:" ? "wss:" : "ws:"
    const current = new WebSocket(url, v1StudioSubprotocol)
    socket = current
    lastSeq = 0
    sentWatch = watchingNothing
    watch()
    current.onmessage = event => {
      if (socket !== current) return
      watch()
      const parsed = v1StudioStreamSchema.safeParse(typeof event.data === "string" ? safeJson(event.data) : null)
      // A frame Studio can't read, or a gap in the sequence, means it may have missed something: start again.
      if (!parsed.success || parsed.data.seq !== lastSeq + 1) { current.close(); return }
      lastSeq = parsed.data.seq
      const frame = parsed.data
      switch (frame.type) {
        case "sync":
          attempt = 0
          setState("live")
          // The server doesn't replay what a closed connection missed, so refetch what's on screen.
          if (connections++ > 0) {
            refreshQueries(client)
            eventListeners.forEach(listener => listener({ type: "sync" }))
          }
          sendWatch()
          break
        case "values":
          applyValues(client, frame.spaceId, frame.resources)
          break
        case "changed":
          invalidate(client, frame.topics)
          break
        case "access":
          refreshQueries(client)
          break
        case "session.ended":
          stopped = true
          endSession()
          break
        case "heartbeat":
          break
      }
    }
    current.onclose = event => {
      if (socket !== current) return
      clearTimeout(silence)
      socket = undefined
      if (event.code === closeCodes.replaced) { setState("replaced"); return }
      if (event.code === closeCodes.sessionEnded) { stopped = true; endSession(); return }
      setState(stopped ? "connecting" : "offline")
      reconnect()
    }
  }

  setState("connecting")
  open()
  return () => {
    stopped = true
    watchListeners.delete(sendWatch)
    clearTimeout(retry)
    clearTimeout(silence)
    const current = socket
    socket = undefined
    current?.close()
    setState("connecting")
  }
}

function safeJson(text: string): unknown {
  try { return JSON.parse(text) } catch { return null }
}

/** Keeps this tab's live connection open while it is signed in. */
export function useStudioStream(client: QueryClient) {
  useEffect(() => connectStudioStream(client), [client])
}
