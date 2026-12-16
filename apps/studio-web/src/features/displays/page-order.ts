import type { Configuration } from "@/api/client"

/** Every page: the pages a display rotates through in order, then its cover pages (HAK-326), which show only for their event. */
export function orderedPages(configuration: Configuration) {
  const byId = new Map(configuration.pages.map(page => [page.id, page]))
  // Drafts can reference missing pages or omit pages from the order.
  const all = [...new Set([...configuration.pageOrder, ...byId.keys()])].flatMap(id => {
    const page = byId.get(id)
    return page ? [page] : []
  })
  return [...all.filter(page => !page.cover), ...all.filter(page => page.cover)]
}

/** The pages a display rotates through, in order: never its cover pages. */
export function rotationPages(configuration: Configuration) {
  return orderedPages(configuration).filter(page => !page.cover)
}
