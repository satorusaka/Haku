import { useEffect, useSyncExternalStore } from "react"
import type { QueryClient, QueryKey } from "@tanstack/react-query"
import { v1StudioSilenceMs, v1StudioStreamSchema, v1StudioSubprotocol, type V1StudioChange } from "@haku/contracts"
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
      return each(keys.screen) ?? [key => key[0] === "displays" && key[2] === "screen"]
    case "display":
      // The display itself, its settings and pairings, and the lists that show its name. Not the draft: the editor
      // owns its unsaved changes.
      return [
        ...(ids.length
          ? ids.flatMap(id => [
            (key: QueryKey) => key.length === 2 && startsWith(key, keys.display(id)),
            (key: QueryKey) => startsWith(key, keys.settings(id)),
            (key: QueryKey) => startsWith(key, keys.pairings(id)),
          ])
          : [(key: QueryKey) => key[0] === "displays" && key.length === 2]),
        key => key[0] === "spaces" && key[2] === "displays",
      ]
    case "displays":
      return [key => key[0] === "spaces" && key[2] === "displays", key => startsWith(key, keys.spaces)]
    case "household":
      return [key => startsWith(key, keys.household)]
    case "extensions":
      // Installed extensions, their update state and the household's update rule. An activation also changes the
      // editor's widget catalog.
      // Not the catalog or release lists: those come from GitHub, not from this server.
      return [
        key => startsWith(key, ["extensions", "installed"]),
        key => startsWith(key, ["extensions", "update-policy"]),
        key => startsWith(key, ["editor", "widgets"]),
      ]
    default:
      // Topics later issues wire up (integrations, resources, people) keep their polls until then.
      return []
  }
}

function invalidate(client: QueryClient, changes: V1StudioChange[]) {
  const matchers = changes.flatMap(queriesFor)
  if (!matchers.length) return
  void client.invalidateQueries({ predicate: query => matchers.some(matches => matches(query.queryKey)) })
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
          if (connections++ > 0) void client.invalidateQueries()
          break
        case "changed":
          invalidate(client, frame.topics)
          break
        case "access":
          void client.invalidateQueries()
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
