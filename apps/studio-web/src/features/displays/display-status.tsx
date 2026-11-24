import { Badge } from "@/components/ui/badge"

/** Published / Not published, from activeRevisionId (D2: no revision numbers in the live UI). */
export function PublishedBadge({ activeRevisionId }: { activeRevisionId: string | null }) {
  return activeRevisionId ? <Badge tone="success">Published</Badge> : <Badge>Not published</Badge>
}
