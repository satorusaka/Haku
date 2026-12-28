import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query"
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@/components/ui/collapsible"
import {
  Activity01Icon as ActivityIcon,
  ArrowRight01Icon as ChevronRightIcon,
  ReloadIcon as RefreshIcon,
} from "@hugeicons/core-free-icons"
import { StudioIcon } from "@/components/haku/icon"
import { Link, useSearchParams } from "react-router"
import { studioApi } from "@/api/client"
import { useFleet } from "@/api/queries"
import { problemMessage } from "@/api/errors"
import { EmptyState } from "@/components/haku/empty-state"
import { PageHeader } from "@/components/haku/page-header"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { lastSeenLabel } from "@/lib/display-profile"
import { ActivityListSkeleton } from "@/features/skeletons/lists"

const key = ["owner", "activity"] as const
type Event = Awaited<ReturnType<typeof studioApi.ownerActivity>>["items"][number]
  | (Awaited<ReturnType<typeof studioApi.displayActivity>>["items"][number] & { result?: undefined; requestId?: undefined })
const actorLabels = {
  owner: "Owner", editor: "Editor", pairing: "Display browser", rule: "Context rule", integration: "Integration", system: "System",
}
export const actionLabels: Record<string, string> = {
  "owner.bootstrap": "Owner set up",
  "setup.finish": "First-time setup finished",
  "owner.recover": "Owner account recovered",
  "installation.restore": "Installation access reset",
  "account.disable": "Editor disabled",
  "account.enable": "Editor re-enabled",
  "account.password": "Password changed",
  "account.oidc.link": "OpenID Connect linked",
  "account.oidc.unlink": "OpenID Connect unlinked",
  "invitation.issue": "Invitation created",
  "invitation.redeem": "Invitation accepted",
  "invitation.revoke": "Invitation revoked",
  "space.create": "Space created",
  "space.rename": "Space renamed",
  "space.archive": "Space archived",
  "membership.assign": "Space member added",
  "membership.remove": "Space member removed",
  "resource.share": "Resource shared",
  "resource.unshare": "Resource sharing stopped",
  "resource.enable": "Resource enabled",
  "resource.disable": "Resource disabled",
  "display.create": "Display created",
  "display.rename": "Display renamed",
  "display.archive": "Display retired",
  "display.move": "Moved to another Space",
  "display.reload": "Screen reloaded",
  "display.publish": "Display published",
  "display.settings": "Display settings changed",
  "display.settings.import": "Display settings imported",
  "display.pin.set": "Display PIN set",
  "display.pin.clear": "Display PIN removed",
  "household.location.set": "Household location set",
  "household.location.clear": "Household location removed",
  "household.timezone.set": "Household time zone changed",
  "household.formats.set": "Household formats changed",
  "household.pin.set": "Settings PIN set",
  "household.pin.clear": "Settings PIN removed",
  "household.defaults.set": "Household defaults changed",
  "background.upload": "Background image uploaded",
  "background.delete": "Background image deleted",
  "display.calibrate": "Screen calibrated",
  "display.request": "Screen asked to be added",
  "display.request.approve": "Screen approved",
  "display.request.deny": "Screen denied",
  "pairing.claim": "Screen paired",
  "pairing.revoke": "Pairing revoked",
  "pairing.unpair": "Display unpaired itself",
  "control.grant": "Control granted",
  "control.revoke": "Control revoked",
  "integration.create": "Integration added",
  "integration.update": "Integration updated",
  "integration.credential": "Integration credential rotated",
  "integration.enable": "Integration enabled",
  "integration.disable": "Integration disabled",
  "integration.runtime-location": "Extension location changed",
  "integration.certificate-trust": "Device certificate trusted",
  "integration.certificate-forget": "Device certificate removed",
  "integration.oauth-sign-in": "Extension account signed in",
  "integration.oauth-sign-out": "Extension account signed out",
  "integration.reconnect": "Integration reconnect requested",
  "integration.retire": "Integration retired",
  "integration.replace": "Integration replaced",
  "integration.write.enable": "Device control enabled",
  "integration.write.disable": "Device control disabled",
  "resource.color": "Calendar colour changed",
  "extension.source.add": "Extension source added",
  "extension.source.remove": "Extension source removed",
  "extension.github.connect": "GitHub account connected",
  "extension.github.disconnect": "GitHub account disconnected",
  "extension.install": "Extension installed",
  "extension.update": "Extension updated",
  "extension.rollback": "Extension rolled back",
  "extension.remove": "Extension removed",
  "extension.update-policy": "Extension update rule changed",
  "extension.skip": "Extension update skipped or allowed again",
  "extension.block": "Extension blocked",
  "extension.unblock": "Extension no longer blocked",
  "extension.community": "Community catalog turned on or off",
  "extension.developer-mode": "Developer mode turned on or off",
  "extension.test-build": "Extension test build installed",
  "extension.computer.add": "Computer connected for live updates",
  "extension.computer.remove": "Computer removed",
  "extension.live.start": "Live updates started",
  "extension.live.end": "Live updates stopped",
  "widget.stage": "Widget staged",
  "widget.activate": "Widget version activated",
  "widget.retire": "Widget retired",
}

export default function OwnerActivity() {
  const client = useQueryClient()
  // ?target=<display id> shows only that display's events (See all from a display's Activity card).
  const target = useSearchParams()[0].get("target") ?? undefined
  const targetName = useFleet().displays.find(display => display.id === target)?.name
  const query = useInfiniteQuery({
    queryKey: [...key, target ?? null],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }): Promise<{ items: Event[]; nextCursor: string | null }> => target ? studioApi.displayActivity(target, pageParam, signal) : studioApi.ownerActivity(pageParam, signal),
    getNextPageParam: last => last.nextCursor ?? undefined,
    // New entries arrive while the page is open; only the newest page is likely to change.
    refetchInterval: query => (query.state.data?.pages.length ?? 0) <= 1 ? 60_000 : false,
  })
  // Back to the newest page, which stays on screen until its new entries arrive.
  const refresh = () => {
    client.setQueryData<typeof query.data>([...key, target ?? null], data => data && { pages: data.pages.slice(0, 1), pageParams: data.pageParams.slice(0, 1) })
    void query.refetch()
  }
  const events = query.data?.pages.flatMap(page => page.items) ?? []
  const error = query.isError && !query.isFetchNextPageError
  return <>
    <PageHeader title="Activity" description={target
      ? <p>{targetName ?? "This display"}, last 30 days. <Link to="/activity" className="text-haku-primary underline underline-offset-2">Show all activity</Link></p>
      : "Last 30 days"}>
      <div className="mt-4">
        <Button variant="outline" loading={query.isFetching && !query.isFetchingNextPage}
          disabled={query.isFetchingNextPage} onClick={refresh}>
          <StudioIcon icon={RefreshIcon} aria-hidden />Refresh activity
        </Button>
      </div>
    </PageHeader>
    {query.isPending ? <ActivityListSkeleton /> :
      error && !events.length ? <EmptyState icon={<StudioIcon icon={ActivityIcon} />} title="Couldn’t load activity" description={problemMessage(query.error)} /> :
      !events.length ? <EmptyState icon={<StudioIcon icon={ActivityIcon} />} title="No recorded activity" description="Changes will appear here as they occur." /> :
      <>
        {error && <Alert variant="error" className="mx-4 mb-4 w-auto sm:mx-6 lg:mx-10">{problemMessage(query.error)}</Alert>}
        <ul aria-label="Audit events" className="divide-y border-y border-haku-divider-subtle">
          {events.map(event => <li key={event.id}><ActivityEntry event={event} /></li>)}
        </ul>
        {(query.hasNextPage || query.isFetchNextPageError) && <div className="grid justify-items-start gap-3 px-4 py-4 sm:px-6 lg:px-10">
          {query.isFetchNextPageError && <Alert variant="error">Couldn’t load older activity. Try again.</Alert>}
          <Button variant="outline" loading={query.isFetchingNextPage} disabled={query.isFetching && !query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}>{query.isFetchNextPageError ? "Retry older activity" : "Load older activity"}</Button>
        </div>}
      </>}
  </>
}

function ActivityEntry({ event }: { event: Event }) {
  return <Collapsible className="group">
    <CollapsibleTrigger className="flex min-h-14 w-full flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 text-start text-sm outline-none hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring sm:px-6 lg:px-10">
      <span className="min-w-32 flex-1 wrap-anywhere font-medium">{Object.hasOwn(actionLabels, event.action) ? actionLabels[event.action] : event.action}</span>
      <span className="text-xs text-haku-secondary">{"actorName" in event && event.actorName ? `${actorLabels[event.actorType]} · ${event.actorName}` : actorLabels[event.actorType]}</span>
      <time dateTime={event.at} className="text-xs text-haku-secondary">{lastSeenLabel(event.at)}</time>
      <StudioIcon icon={ChevronRightIcon} aria-hidden className="size-4 shrink-0 text-haku-secondary transition-transform duration-200 in-data-[panel-open]:rotate-90 motion-reduce:transition-none" />
    </CollapsibleTrigger>
    <CollapsiblePanel render={<dl />} className="grid gap-2 px-4 pt-1 pb-4 text-xs sm:px-6 lg:px-10">
      <EventField label="Action code" value={event.action} />
      {event.result && <EventField label="Result" value={event.result} />}
      {event.actorId && <EventField label="Actor ID" value={event.actorId} />}
      {event.targetIds.length > 0 && <EventField label="Target IDs" value={event.targetIds.join(", ")} />}
      {event.requestId && <EventField label="Request ID" value={event.requestId} />}
    </CollapsiblePanel>
  </Collapsible>
}

function EventField({ label, value }: { label: string; value: string }) {
  return <div className="grid gap-1 sm:grid-cols-[7rem_minmax(0,1fr)]">
    <dt className="text-haku-secondary">{label}</dt>
    <dd className="wrap-anywhere font-mono">{value}</dd>
  </div>
}
