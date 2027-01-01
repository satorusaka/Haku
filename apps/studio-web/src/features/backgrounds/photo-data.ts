import type { PhotoPageView, PhotoSelection, V1Background } from "@haku/contracts"
import type { BackgroundPhoto } from "@haku/renderer-react"
import { useInfiniteQuery, useQuery } from "@tanstack/react-query"
import { useEffect, useMemo } from "react"
import { studioApi } from "@/api/client"
import { fallbackPollMs } from "@/api/queries"
import { choosePhoto, previewPhotoUrl } from "./photos"

const photoKeys = {
  sources: ["photo-sources"] as const,
  collections: (id: string) => ["photo-sources", id, "collections"] as const,
  inside: (id: string, path: string) => ["photo-sources", id, "inside", path] as const,
  search: (id: string, query: string) => ["photo-sources", id, "search", query] as const,
  preview: (id: string, picks: string[]) => ["photo-sources", id, "preview", ...picks] as const,
}

/** The connections that offer photos, checked again now and then: one can go offline while the settings are open. */
export const usePhotoSources = () => useQuery({
  queryKey: photoKeys.sources, queryFn: ({ signal }) => studioApi.photoSources(signal), refetchInterval: fallbackPollMs,
})

/** A cursor the source gave before would go round for ever. */
const nextCursor = (last: PhotoPageView, _pages: unknown, _param: unknown, used: (string | null)[]) =>
  last.next !== null && !used.includes(last.next) ? last.next : undefined

/** The photos of one collection, or what a search finds anywhere in the source, a page at a time. */
export function usePhotos(integrationId: string, path: string | null, search: string) {
  const query = useInfiniteQuery({
    enabled: search !== "" || path !== null,
    queryKey: search ? photoKeys.search(integrationId, search) : photoKeys.inside(integrationId, path ?? ""),
    queryFn: ({ pageParam, signal }) => search ? studioApi.searchPhotos(integrationId, search, pageParam, signal)
      : studioApi.photosInside(integrationId, path!, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: nextCursor,
  })
  // A photo can come up twice when some are added between two pages.
  const photos = useMemo(() => [...new Map(query.data?.pages.flatMap(page => page.photos).map(photo => [photo.id, photo])).values()], [query.data])
  return { ...query, photos }
}

/** Everything a source lists. Later pages follow on their own, so search looks through all of it. */
export function usePhotoCollections(integrationId: string) {
  const query = useInfiniteQuery({
    queryKey: photoKeys.collections(integrationId),
    queryFn: ({ pageParam, signal }) => studioApi.photoCollections(integrationId, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: nextCursor,
  })
  const { hasNextPage, isFetching, isError, fetchNextPage } = query
  useEffect(() => { if (hasNextPage && !isFetching && !isError) void fetchNextPage() }, [hasNextPage, isFetching, isError, fetchNextPage])
  return { ...query, collections: query.data?.pages.flatMap(page => page.collections) ?? [] }
}

/** A few photos a background would show and the picks that are gone, saved or not. */
export function usePhotoPreview(background: V1Background | null | undefined) {
  return useSelectionPreview(background?.type === "photos" ? background : null)
}
function useSelectionPreview(photos: Pick<PhotoSelection, "source"> | null) {
  return useQuery({
    enabled: photos !== null,
    queryKey: photoKeys.preview(photos?.source.integrationId ?? "", photos?.source.picks.map(({ kind, id }) => JSON.stringify([kind, id])) ?? []),
    queryFn: ({ signal }) => studioApi.photoPreview(photos!.source.integrationId, photos!.source.picks, signal),
    staleTime: 5 * 60_000, retryOnMount: false,
    refetchInterval: query => query.state.status === "error" ? fallbackPollMs : false,
  })
}

/** The photo standing in for a Photos background wherever Studio draws a page. */
export function useBackgroundPhoto(background: V1Background | null | undefined, screen: { widthCssPx: number; heightCssPx: number }) {
  const photos = background?.type === "photos" ? background : null
  const photo = useSelectionPhoto(photos, { width: screen.widthCssPx, height: screen.heightCssPx })
  const src = photo && photos ? previewPhotoUrl(photo.src, photos) : undefined
  return useMemo(() => photo && src ? { ...photo, src } : photo, [photo, src])
}

/** The photo standing in for what a Photos widget shows, chosen for the shape of its tile. */
export function useSelectionPhoto(photos: PhotoSelection | null, box: { width: number; height: number }) {
  const { data } = useSelectionPreview(photos)
  const photo = photos && data ? choosePhoto(data.photos, box, photos.orientation) : undefined
  return useMemo(() => {
    if (!photo) return undefined
    const { image, focus, takenAt, place, album } = photo
    return { src: image, focus, takenAt, place, album } satisfies BackgroundPhoto
  }, [photo])
}
