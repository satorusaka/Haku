import { useMutation, useQueries, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query"
import type { V1HouseholdDefaults, V1HouseholdDefaultsDocument, V1RuntimeSnapshot } from "@haku/contracts"
import { useMemo } from "react"
import { householdFormats, type DisplayFormats } from "@haku/renderer-react"

import { serverReady, studioApi, type Display, type Space } from "@/api/client"

export const keys = {
  auth: ["auth"] as const,
  spaces: ["spaces"] as const,
  displays: (spaceId: string) => ["spaces", spaceId, "displays"] as const,
  display: (displayId: string) => ["displays", displayId] as const,
  draft: (displayId: string) => ["displays", displayId, "draft-pages"] as const,
  configuration: (displayId: string, revisionId: string | null) => ["displays", displayId, "configuration", revisionId] as const,
  pairings: (displayId: string) => ["displays", displayId, "pairings"] as const,
  settings: (displayId: string) => ["displays", displayId, "settings"] as const,
  household: ["household"] as const,
  householdDefaults: ["household", "defaults"] as const,
  backgroundImages: ["background-images"] as const,
  health: ["health"] as const,
  displayRequests: ["display-requests"] as const,
  notifications: ["notifications"] as const,
  widgetIntegrations: ["widget-integrations"] as const,
  screen: (displayId: string) => ["displays", displayId, "screen"] as const,
}

export const useAuthState = () => useQuery({ queryKey: keys.auth, queryFn: ({ signal }) => studioApi.authState(signal), staleTime: 60_000 })

export const useSpaces = () => useQuery({ queryKey: keys.spaces, queryFn: ({ signal }) => studioApi.spaces(signal) })

/**
 * Every display the actor can see. The API lists displays per Space, so Studio reads each Space
 * (in parallel) and merges them for the fleet's Space column and filter.
 */
export function useFleet() {
  const spaces = useSpaces()
  const active = (spaces.data ?? []).filter(space => !space.archived)
  const lists = useQueries({
    queries: active.map(space => ({
      queryKey: keys.displays(space.id),
      queryFn: ({ signal }: { signal: AbortSignal }) => studioApi.displays(space.id, signal),
    })),
  })
  const error = spaces.error ?? lists.find(list => list.error)?.error ?? null
  const pending = spaces.isPending || lists.some(list => list.isPending)
  const displays: Display[] = lists.flatMap(list => list.data ?? []).filter(display => !display.archived)
  return {
    spaces: active,
    spaceCount: spaces.isSuccess ? active.length : undefined,
    displays,
    pending,
    error,
    fetching: spaces.isFetching || lists.some(list => list.isFetching),
    refetch: async () => {
      await spaces.refetch()
      await Promise.all(lists.map(list => list.refetch()))
    },
  }
}

/** Shows what the list it was opened from knows while the display itself loads. */
export function useDisplay(displayId: string) {
  const client = useQueryClient()
  return useQuery({
    queryKey: keys.display(displayId), queryFn: ({ signal }) => studioApi.display(displayId, signal),
    placeholderData: listedDisplay(client, displayId),
  })
}

/** A display as the last list that was read has it. */
export const listedDisplay = (client: QueryClient, displayId: string) => client.getQueryData<Space[]>(keys.spaces)
  ?.flatMap(space => client.getQueryData<Display[]>(keys.displays(space.id)) ?? []).find(display => display.id === displayId)

/** The published configuration when there is one, otherwise the draft (created with the display). */
export function useDisplayConfiguration(display: Display | undefined) {
  return useQuery({
    enabled: Boolean(display),
    queryKey: keys.configuration(display?.id ?? "", display?.activeRevisionId ?? null),
    queryFn: async ({ signal }) => {
      const d = display!
      if (d.activeRevisionId) {
        const revision = await studioApi.revision(d.id, d.activeRevisionId, signal)
        return { source: "published" as const, configuration: revision.configuration, publishedAt: revision.publishedAt }
      }
      const draft = await studioApi.draft(d.id, signal)
      return { source: "draft" as const, configuration: draft.configuration, publishedAt: null }
    },
  })
}

/** Owner only. The pairing overlay owns its polling lifecycle. */
export const usePairings = (displayId: string, enabled: boolean) =>
  useQuery({
    enabled,
    queryKey: keys.pairings(displayId),
    queryFn: ({ signal }) => studioApi.pairings(displayId, signal),

  })

// The live connection (api/studio-stream.ts) refetches these the moment they change. The slow polls below cover what
// changes with time alone (a waiting screen's request lapsing, a screen going quiet) and the time the stream is down.
export const fallbackPollMs = 60_000

/** Owner only. Screens waiting to be added, for the tray and the Add display dialog. */
export const useDisplayRequests = (enabled: boolean) =>
  useQuery({ enabled, queryKey: keys.displayRequests, queryFn: ({ signal }) => studioApi.displayRequests(signal), refetchInterval: fallbackPollMs })

/** The tray's feed. */
export const useNotifications = () =>
  useQuery({ queryKey: keys.notifications, queryFn: ({ signal }) => studioApi.notifications(signal), refetchInterval: fallbackPollMs, staleTime: 10_000 })

/** The connected integrations and what each can feed a widget. Kept fresh by the live connection, as resources are. */
export const useWidgetIntegrations = () =>
  useQuery({ queryKey: keys.widgetIntegrations, queryFn: ({ signal }) => studioApi.widgetIntegrations(signal), refetchInterval: fallbackPollMs })

/** Owner only. The screen paired with a display. */
export const useDisplayScreen = (displayId: string, enabled: boolean) =>
  useQuery({ enabled, queryKey: keys.screen(displayId), queryFn: ({ signal }) => studioApi.displayScreen(displayId, signal), refetchInterval: fallbackPollMs })

/**
 * Owner only. A published display's revision with its live values, for previews. Pushed values for its Space refresh it
 * while the caller watches that Space (api/studio-stream.ts); the slow poll covers a dropped connection.
 */
export const useDisplayLive = (display: Display | undefined, enabled = true) => {
  const queryKey = ["overview", "live", display?.id, display?.activeRevisionId]
  return useQuery({
    queryKey, enabled: enabled && Boolean(display?.activeRevisionId),
    meta: { spaceId: display?.spaceId }, refetchInterval: fallbackPollMs,
    queryFn: ({ signal, client }) =>
      studioApi.ownerDisplayLive(display!.id, client.getQueryData<{ snapshot: V1RuntimeSnapshot | null }>(queryKey)?.snapshot, signal),
  })
}

/** Asked only while the live connection is down, to tell a server that is offline from a connection that dropped. */
export const useServerReady = (enabled: boolean) =>
  useQuery({ enabled, queryKey: keys.health, queryFn: ({ signal }) => serverReady(signal), refetchInterval: 30_000, staleTime: 0, retry: false })

export const useDisplaySettings = (displayId: string, enabled = true) =>
  useQuery({ enabled, queryKey: keys.settings(displayId), queryFn: ({ signal }) => studioApi.displaySettings(displayId, signal) })

export const useHousehold = () => useQuery({ queryKey: keys.household, queryFn: ({ signal }) => studioApi.household(signal), staleTime: 60_000 })

/** The household's calendars, holidays calendar, weather source and media player (P-HAK-17), with what they stand for now. */
export const useHouseholdDefaults = () =>
  useQuery({ queryKey: keys.householdDefaults, queryFn: ({ signal }) => studioApi.householdDefaults(signal), staleTime: 60_000 })

/** Saves the household defaults. The change shows at once (a reordered list doesn't jump back) and is undone if refused. */
export function useSetHouseholdDefaults() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (defaults: V1HouseholdDefaults) => studioApi.setHouseholdDefaults(defaults),
    onMutate: async defaults => {
      await client.cancelQueries({ queryKey: keys.householdDefaults })
      const before = client.getQueryData<V1HouseholdDefaultsDocument>(keys.householdDefaults)
      if (before) client.setQueryData<V1HouseholdDefaultsDocument>(keys.householdDefaults, { ...before, ...defaults })
      return { before }
    },
    onError: (_error, _defaults, context) => { if (context?.before) client.setQueryData(keys.householdDefaults, context.before) },
    onSuccess: saved => client.setQueryData(keys.householdDefaults, saved),
  })
}

/** The clock Studio writes its own times on: the household's Time format, else its Region's, else 24-hour. */
export function studioHourCycle(formats: DisplayFormats): "h23" | "h12" {
  if (formats.hourCycle) return formats.hourCycle
  return formats.locale && new Intl.DateTimeFormat(formats.locale, { hour: "numeric" }).resolvedOptions().hour12 ? "h12" : "h23"
}

/** The household's language, clock and time zone, for widget previews and Studio's own times (ADR-040). */
export function useHouseholdFormats(): DisplayFormats {
  const household = useHousehold().data
  return useMemo(() => householdFormats(household), [household])
}

export const useBackgroundImages = (enabled = true) =>
  useQuery({ enabled, queryKey: keys.backgroundImages, queryFn: ({ signal }) => studioApi.backgroundImages(signal) })
export const useBackgroundImageUsage = (enabled = true) =>
  useQuery({ enabled, queryKey: [...keys.backgroundImages, "usage"], queryFn: ({ signal }) => studioApi.backgroundImageUsage(signal) })
