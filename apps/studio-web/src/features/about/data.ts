import { useQuery } from "@tanstack/react-query"
import { studioApi } from "@/api/client"

export const useAbout = () => useQuery({ queryKey: ["about"], queryFn: ({ signal }) => studioApi.about(signal) })

/** Every page asks, for the mark beside About. The server reads GitHub at most every six hours. */
export const useReleases = () => useQuery({
  queryKey: ["about", "releases"], queryFn: ({ signal }) => studioApi.aboutReleases(signal),
  staleTime: 60 * 60_000, refetchOnWindowFocus: false, retry: false,
})
