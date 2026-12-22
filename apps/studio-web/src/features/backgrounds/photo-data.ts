import type { V1Background } from "@haku/contracts"
import type { BackgroundPhoto } from "@haku/renderer-react"
import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { useEffect } from "react"
import { studioApi } from "@/api/client"
import { fallbackPollMs } from "@/api/queries"
import { choosePhoto } from "./photos"

const photoKeys = {
  sources: ["photo-sources"] as const,
  collections: (id: string) => ["photo-sources", id, "collections"] as const,
  preview: (id: string, picks: string[]) => ["photo-sources", id, "preview", ...picks] as const,
}

/** The connections that offer photos, checked again now and then: one can go offline while the settings are open. */
export const usePhotoSources = () => useQuery({
  queryKey: photoKeys.sources, queryFn: ({ signal }) => studioApi.photoSources(signal), refetchInterval: fallbackPollMs,
})

/** Everything a source lists. Later pages follow on their own, so search looks through all of it. */
export function usePhotoCollections(integrationId: string) {
  const query = useInfiniteQuery({
    queryKey: photoKeys.collections(integrationId),
    queryFn: ({ pageParam, signal }) => studioApi.photoCollections(integrationId, pageParam, signal),
    initialPageParam: null as string | null,
    // A cursor the source gave before would go round for ever.
    getNextPageParam: (last, _pages, _param, used) => last.next !== null && !used.includes(last.next) ? last.next : undefined,
  })
  const { hasNextPage, isFetching, isError, fetchNextPage } = query
  useEffect(() => { if (hasNextPage && !isFetching && !isError) void fetchNextPage() }, [hasNextPage, isFetching, isError, fetchNextPage])
  return { ...query, collections: query.data?.pages.flatMap(page => page.collections) ?? [] }
}

/** A few photos a background would show and the picks that are gone, saved or not. */
export function usePhotoPreview(background: V1Background | null | undefined) {
  const photos = background?.type === "photos" ? background : undefined
  return useQuery({
    enabled: photos !== undefined,
    queryKey: photoKeys.preview(photos?.source.integrationId ?? "", photos?.source.picks.map(({ kind, id }) => JSON.stringify([kind, id])) ?? []),
    queryFn: ({ signal }) => studioApi.photoPreview(photos!.source.integrationId, photos!.source.picks, signal),
    staleTime: 5 * 60_000, retryOnMount: false,
    refetchInterval: query => query.state.status === "error" ? fallbackPollMs : false,
  })
}

/** The photo standing in for a Photos background wherever Studio draws a page. */
export function useBackgroundPhoto(background: V1Background | null | undefined, screen: { widthCssPx: number; heightCssPx: number }) {
  const { data } = usePhotoPreview(background)
  const photo = background?.type === "photos" && data
    ? choosePhoto(data.photos, { width: screen.widthCssPx, height: screen.heightCssPx }, background.orientation) : undefined
  return photo && { src: photo.image, focus: photo.focus } satisfies BackgroundPhoto
}
