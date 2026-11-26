import type { Configuration } from "@/api/client"

export function orderedPages(configuration: Configuration) {
  const byId = new Map(configuration.pages.map(page => [page.id, page]))
  // Drafts can reference missing pages or omit pages from the order.
  return [...new Set([...configuration.pageOrder, ...byId.keys()])].flatMap(id => {
    const page = byId.get(id)
    return page ? [page] : []
  })
}
