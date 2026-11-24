import { useCallback, useRef } from 'react'
import { ArrowUpRight01Icon, QrCodeIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { OwnerAction } from '@studio/components/shell'
import { Card, EmptyState, KeyValueRow, PageHeader, StatusBadge } from '@studio/components/studio'
import { DetailColumns, PageInsets, ResponsiveDialogContent } from '@studio/components/templates'
import { Alert, AlertDescription, AlertTitle } from '@studio/components/ui/alert'
import { Button } from '@studio/components/ui/button'
import { Dialog } from '@studio/components/ui/dialog'
import { Skeleton } from '@studio/components/ui/skeleton'
import type { Account } from './auth.tsx'
import { loadOverview } from './display-api.ts'
import { lastSeen } from './displays.tsx'
import { PairingContent, usePairing } from './pairing.tsx'
import { requestMessage, useRead } from './requests.ts'

const day = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' })

function Overview({ id, account, expireSession }: { id: string; account: Account; expireSession: () => void }) {
  const owner = account.role === 'owner'
  const read = useCallback((signal: AbortSignal) => loadOverview(id, owner, signal), [id, owner])
  const state = useRead(read, expireSession)
  const pairing = usePairing(expireSession)
  const opener = useRef<HTMLElement>(null)
  const location = useLocation()
  const savedSearch = typeof location.state?.fleetSearch === 'string' && location.state.fleetSearch.startsWith('?') ? location.state.fleetSearch : ''
  const back = <Link to={{ pathname: '/displays', search: savedSearch }} className="underline-offset-4 hover:underline">Displays /</Link>

  if (!state.data) return <PageInsets className="space-y-6 py-7">
    <PageHeader title="Display details" breadcrumb={back} />
    {state.pending ? <div role="status" aria-label="Loading display details"><Skeleton className="h-48 w-full" /></div> :
      <EmptyState kind="error" title="Display details couldn’t load" description={requestMessage(state.error, 'Check the server connection, then try again.')} action={<Button onClick={state.refresh}>Retry loading</Button>} />}
  </PageInsets>

  const { display, space, draft, revision, pairing: active } = state.data
  const configuration = revision?.configuration ?? draft.configuration
  const orientation = configuration.defaultOrientation
  const profile = configuration.profiles[orientation]
  const orientationLabel = orientation === 'landscape' ? 'Landscape' : 'Portrait'
  const profileLabel = profile ? `${profile.widthCssPx} × ${profile.heightCssPx} · ${orientationLabel} · ${profile.cols} × ${profile.rows}` : 'Profile unavailable'
  const detail = [profile && `${orientationLabel} · ${profile.widthCssPx} × ${profile.heightCssPx} · ${profile.cols} × ${profile.rows}`, space?.name].filter(Boolean).join(' · ')
  const launchPath = `/display/${encodeURIComponent(display.id)}`
  const attempt = pairing.attempt
  const pairAction = active ? 'Pair replacement' : 'Pair display'

  return (
    <PageInsets className="space-y-6 py-5 md:py-7">
      <PageHeader breadcrumb={back} title={display.name} description={detail} actions={<Button variant="secondary" render={<a href={launchPath} target="_blank" rel="noopener noreferrer" />} nativeButton={false} className="max-md:h-10">
        <HugeiconsIcon icon={ArrowUpRight01Icon} aria-hidden="true" />Open display
      </Button>} />
      <div className="border-b border-border-default"><span className="inline-flex border-b-2 border-accent-solid px-3 pb-2 text-studio-small">Overview</span></div>
      {Boolean(state.error) && <Alert variant="warning" role="status"><AlertTitle>Display details couldn’t refresh</AlertTitle><AlertDescription>{requestMessage(state.error, 'Showing the last loaded details.')}</AlertDescription><Button variant="secondary" size="sm" onClick={state.refresh}>Retry refresh</Button></Alert>}
      <DetailColumns
        main={<Card title="Status" flatOnPhone><dl>
          <KeyValueRow label="Last seen" value={lastSeen(display.lastSeenAt)} />
          <KeyValueRow label={revision ? 'Published profile' : 'Draft profile'} value={profile ? <>
            <span className="hidden md:inline">{profileLabel}</span>
            <span className="md:hidden">{profile.widthCssPx} × {profile.heightCssPx} · {profile.cols} × {profile.rows}</span>
          </> : profileLabel} mono />
          <KeyValueRow label="Space" value={space?.name ?? 'Unavailable'} />
          <KeyValueRow label="Pages" value={String(configuration.pages.length)} mono />
          <KeyValueRow label="Published" value={revision ? day.format(new Date(revision.publishedAt)) : <StatusBadge>Unpublished</StatusBadge>} />
        </dl></Card>}
        side={<Card title="Pairing" flatOnPhone>
          <dl>
            {owner && <KeyValueRow label="Status" value={active ? <StatusBadge tone="success">Paired</StatusBadge> : <StatusBadge>Unpaired</StatusBadge>} />}
            {active && <KeyValueRow label="Paired since" value={day.format(new Date(active.createdAt))} />}
            <KeyValueRow label="Launch URL" value={<a href={launchPath} target="_blank" rel="noopener noreferrer" title={launchPath} className="block truncate hover:underline">{launchPath}</a>} mono />
          </dl>
          <div className="flex flex-wrap gap-2 border-t border-border-default px-4 py-3">
            <OwnerAction role={account.role} variant="secondary" onClick={event => { opener.current = event.currentTarget; pairing.issue(display, active?.id) }}>
              <HugeiconsIcon icon={QrCodeIcon} aria-hidden="true" />{pairAction}
            </OwnerAction>
          </div>
        </Card>}
      />
      <Dialog open={Boolean(attempt)} onOpenChange={open => { if (!open) pairing.close() }}>
        <ResponsiveDialogContent finalFocus={() => opener.current} className="md:max-w-[37.5rem]">
          {attempt && <PairingContent attempt={attempt} retry={() => pairing.issue(display, attempt.previousPairingId)} close={pairing.close} complete={pairing.close} refresh={state.refresh} expireSession={expireSession} />}
        </ResponsiveDialogContent>
      </Dialog>
    </PageInsets>
  )
}

export function DisplayOverview({ account, expireSession }: { account: Account; expireSession: () => void }) {
  const id = useParams().displayId
  return id ? <Overview key={id} id={id} account={account} expireSession={expireSession} /> : null
}
