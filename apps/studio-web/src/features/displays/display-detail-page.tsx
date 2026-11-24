import { useState } from "react"
import { Link, useParams } from "react-router"
import { ArrowLeft01Icon, LinkSquare02Icon, QrCodeIcon } from "@hugeicons/core-free-icons"

import { launchUrl } from "@/api/client"
import { isNotFound, problemMessage } from "@/api/errors"
import { useDisplay, useDisplayConfiguration, useFleet, usePairings } from "@/api/queries"
import { Card } from "@/components/haku/card"
import { CopyField } from "@/components/haku/copy-field"
import { EmptyState } from "@/components/haku/empty-state"
import { KeyValueList, KeyValueRow } from "@/components/haku/key-value"
import { OwnerOnly } from "@/components/haku/owner-only"
import { PageHeader } from "@/components/haku/page-header"
import { Icon } from "@/components/icon"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { PairDialog } from "@/features/displays/pair-dialog"
import { PublishedBadge } from "@/features/displays/display-status"
import { LiveShell } from "@/features/live-shell"
import { describeConfiguration } from "@/lib/display-profile"
import { relativeTime, shortDate } from "@/lib/format"
import { useIsOwner } from "@/session/session"
import { DetailGrid, DetailPage } from "@/templates/pages"

/** Inline placeholder (a span, because values sit inside text). */
function RowSkeleton() {
  return <span aria-hidden className="inline-block h-4 w-32 animate-pulse rounded-md bg-surface-raised align-middle motion-reduce:animate-none" />
}

/** F4 · Display detail, Overview tab (N3 on phones). Other tabs come with their own slices (D3). */
export function DisplayDetailPage() {
  const { displayId = "" } = useParams()
  const isOwner = useIsOwner()
  const display = useDisplay(displayId)
  const configuration = useDisplayConfiguration(display.data)
  const fleet = useFleet()
  const pairings = usePairings(displayId, { enabled: isOwner && display.isSuccess })
  const [pairing, setPairing] = useState(false)

  const name = display.data?.name ?? "Display"
  const crumbs = [{ label: "Displays", to: "/displays" }, { label: name }]

  if (display.isError) {
    return (
      <LiveShell crumbs={[{ label: "Displays", to: "/displays" }, { label: "Display" }]}>
        <EmptyState
          variant={isNotFound(display.error) ? "no-results" : "error"}
          title={isNotFound(display.error) ? "This display isn’t available" : "Couldn’t load this display"}
          description={
            isNotFound(display.error)
              ? "It may have been retired, or it isn’t in a Space you’re in."
              : problemMessage(display.error)
          }
          action={
            isNotFound(display.error) ? (
              <Button variant="secondary" render={<Link to="/displays" />} nativeButton={false}>
                <Icon icon={ArrowLeft01Icon} />
                Back to Displays
              </Button>
            ) : (
              <Button variant="secondary" onClick={() => void display.refetch()} loading={display.isFetching}>
                Try again
              </Button>
            )
          }
        />
      </LiveShell>
    )
  }

  const d = display.data
  const facts = configuration.data ? describeConfiguration(configuration.data.configuration) : null
  const space = d ? fleet.spaces.find(s => s.id === d.spaceId)?.name : undefined
  const meta = facts && space ? [facts.orientationLabel, facts.size, facts.grid, space].filter(Boolean).join(" · ") : undefined
  const active = pairings.data?.find(p => p.revokedAt === null)

  return (
    <LiveShell crumbs={crumbs}>
      <DetailPage
        header={
          <PageHeader
            breadcrumb={
              <Link to="/displays" className="rounded-sm hover:text-text-primary focus-ring md:hidden">
                Displays /
              </Link>
            }
            title={d ? d.name : <span aria-label="Loading" className="inline-block h-7 w-56 animate-pulse rounded-md bg-surface-raised motion-reduce:animate-none" />}
            meta={meta ?? <span aria-hidden className="inline-block h-4 w-72 animate-pulse rounded-md bg-surface-raised motion-reduce:animate-none" />}
            actions={
              d ? (
                <Button variant="secondary" render={<a href={launchUrl(d.id)} target="_blank" rel="noreferrer" />} nativeButton={false}>
                  <Icon icon={LinkSquare02Icon} />
                  Open display
                </Button>
              ) : null
            }
          />
        }
      >
        {() => (
          <DetailGrid
            main={
              <Card title="Status">
                <KeyValueList>
                  <KeyValueRow label="Space">{space ?? <RowSkeleton />}</KeyValueRow>
                  <KeyValueRow
                    label="Published"
                    meta={configuration.data?.publishedAt ? shortDate(configuration.data.publishedAt) : undefined}
                  >
                    {d ? <PublishedBadge activeRevisionId={d.activeRevisionId} /> : <RowSkeleton />}
                  </KeyValueRow>
                  <KeyValueRow label="Last seen">{d ? relativeTime(d.lastSeenAt) : <RowSkeleton />}</KeyValueRow>
                  <KeyValueRow label="Profile" mono={Boolean(facts)}>
                    {facts ? facts.profileLine : configuration.isError ? "Couldn’t load the profile" : <RowSkeleton />}
                  </KeyValueRow>
                  <KeyValueRow label="Pages">
                    {facts ? facts.pagesLine : configuration.isError ? "Couldn’t load the pages" : <RowSkeleton />}
                  </KeyValueRow>
                </KeyValueList>
              </Card>
            }
            aside={
              <OwnerOnly>
                <Card
                  title="Pairing"
                  description="The browser this display runs in."
                  footer={
                    pairings.isSuccess ? (
                      <Button variant="secondary" size="s" onClick={() => setPairing(true)}>
                        <Icon icon={QrCodeIcon} />
                        {active ? "Pair replacement" : "Pair display"}
                      </Button>
                    ) : null
                  }
                >
                  {pairings.isError ? (
                    <p className="px-4 py-3 text-text-secondary">{problemMessage(pairings.error)}</p>
                  ) : (
                    <KeyValueList>
                      <KeyValueRow label="Status">
                        {pairings.isPending ? <RowSkeleton /> : active ? <Badge tone="success">Paired</Badge> : <Badge>Unpaired</Badge>}
                      </KeyValueRow>
                      {active ? <KeyValueRow label="Paired since">{shortDate(active.createdAt)}</KeyValueRow> : null}
                      {d ? (
                        <div className="grid gap-1.5 px-4 py-3">
                          <dt className="text-text-secondary">Launch URL</dt>
                          <dd className="min-w-0">
                            <CopyField value={launchUrl(d.id)} name="launch URL" />
                          </dd>
                        </div>
                      ) : null}
                    </KeyValueList>
                  )}
                </Card>
              </OwnerOnly>
            }
          />
        )}
      </DetailPage>
      {isOwner && d ? (
        <PairDialog display={d} open={pairing} onOpenChange={setPairing} mode={active ? "replacement" : "first"} />
      ) : null}
    </LiveShell>
  )
}
