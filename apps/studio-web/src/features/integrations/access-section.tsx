import { useQuery } from "@tanstack/react-query"
import { studioApi, type Integration } from "@/api/client"
import { DetailSection } from "@/components/haku/detail-section"
import { integrationKeys } from "./data"

const date = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" })

/**
 * "Access" (HAK-511): what the Owner approved for this connection's code, one line per permission, worded like the
 * consent they gave. Updates and rollbacks that need more stop and ask; anything listed here they already allowed.
 */
export function AccessSection({ integration, compact }: { integration: Integration; compact: boolean }) {
  const access = useQuery({
    queryKey: integrationKeys.access(integration.id),
    queryFn: ({ signal }) => studioApi.integrationAccess(integration.id, signal),
  })
  if (!access.data?.approvedAt) return null
  const { items, publisher, approvedVersion, approvedAt } = access.data
  return <div className="min-w-0 xl:col-start-2 xl:row-span-2 xl:row-start-1"><DetailSection title="Access" compact={compact}>
    <ul>
      {items.map(item => <li key={item.text} className="border-b border-haku-divider-subtle px-4 py-2.5 text-sm text-haku-primary last:border-b-0">{item.text}</li>)}
      {!items.length && <li className="px-4 py-2.5 text-sm text-haku-secondary">Runs code with no extra access.</li>}
    </ul>
    <p className="border-t border-haku-divider-subtle px-4 py-3 text-sm text-haku-secondary">
      {publisher ? <>You approved this for <span className="font-mono text-xs">{publisher}</span>{approvedVersion ? ` ${approvedVersion}` : ""} on {date.format(new Date(approvedAt))}. Updates that need more ask first.</>
        : "This comes with Haku and updates with it."}
    </p>
  </DetailSection></div>
}
