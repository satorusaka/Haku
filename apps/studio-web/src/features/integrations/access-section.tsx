import { useQuery } from "@tanstack/react-query"
import { AlarmClockIcon, CloudIcon, CodeIcon, Database01Icon, Key01Icon, Location01Icon, Router01Icon, TouchInteraction01Icon, UserCircleIcon } from "@hugeicons/core-free-icons"
import type { V1IntegrationAccess } from "@haku/contracts"
import { studioApi, type Integration } from "@/api/client"
import { StudioIcon, type StudioGlyph } from "@/components/haku/icon"
import { integrationKeys } from "./data"
import { MainSection } from "./side-section"

const date = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" })
const icons: Record<V1IntegrationAccess["items"][number]["kind"], StudioGlyph> = {
  code: CodeIcon, host: CloudIcon, device: Router01Icon, location: Location01Icon, secret: Key01Icon, actions: TouchInteraction01Icon,
  storage: Database01Icon, signin: UserCircleIcon, events: AlarmClockIcon,
}

/**
 * "Access" (HAK-511): what the Owner approved for this connection's code, one line per permission, worded like the
 * consent they gave. Updates and rollbacks that need more stop and ask; anything listed here they already allowed.
 */
export function AccessSection({ integration }: { integration: Integration }) {
  const access = useQuery({
    queryKey: integrationKeys.access(integration.id),
    queryFn: ({ signal }) => studioApi.integrationAccess(integration.id, signal),
  })
  if (!access.data?.approvedAt) return null
  const { items, publisher, approvedVersion, approvedAt } = access.data
  return <MainSection title="Access" detail="Runs in Haku’s sandbox">
    <ul className="mt-2">
      {items.map(item => <li key={item.text} className="flex items-start gap-3 py-2 text-sm">
        <StudioIcon icon={icons[item.kind]} size={18} strokeWidth={1.5} aria-hidden className="mt-px shrink-0 text-haku-secondary" /><span className="min-w-0 wrap-anywhere">{item.text}</span>
      </li>)}
      {!items.length && <li className="py-2 text-sm text-haku-secondary">Runs code with no extra access.</li>}
    </ul>
    <p className="mt-2 text-xs text-haku-tertiary">
      {publisher ? <>Approved for <span className="font-mono">{publisher}</span>{approvedVersion ? ` ${approvedVersion}` : ""} on {date.format(new Date(approvedAt))}</>
        : "Comes with Haku and updates with it"}
    </p>
  </MainSection>
}
