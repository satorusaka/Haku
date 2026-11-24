import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Add01Icon, ArrowDown01Icon, FilterIcon, MoreVerticalIcon, RefreshIcon, Search01Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { cn } from 'cn'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { OwnerAction } from '@studio/components/shell'
import { EmptyState, IconButton, MobileListRow, PageHeader, StatusBadge, Toolbar } from '@studio/components/studio'
import { FleetRow, FleetTable, PageInsets, ResponsiveDialogContent } from '@studio/components/templates'
import { Alert, AlertDescription, AlertTitle } from '@studio/components/ui/alert'
import { Button } from '@studio/components/ui/button'
import { Dialog, DialogClose, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@studio/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@studio/components/ui/dropdown-menu'
import { Input } from '@studio/components/ui/input'
import { Kbd } from '@studio/components/ui/kbd'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@studio/components/ui/select'
import { TableCell } from '@studio/components/ui/table'
import type { Account } from './auth.tsx'
import { loadFleet, registerDisplay } from './display-api.ts'
import type { Display, Space } from './display-api.ts'
import { PairingContent, usePairing } from './pairing.tsx'
import { requestMessage, signedOut, useRead } from './requests.ts'

const ALL_SPACES = 'all'
const lastSeenFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
type Fleet = Awaited<ReturnType<typeof loadFleet>>

function mergeFleet(previous: Fleet, next: Fleet) {
  const failed = new Set(next.failedSpaces.map(space => space.id))
  return { ...next, displays: [...next.displays, ...previous.displays.filter(display => failed.has(display.spaceId))] }
}

export const displayRoute = (id: string) => `/displays/${encodeURIComponent(id)}`
export const lastSeen = (time: string | null) => time ? lastSeenFormat.format(new Date(time)) : 'Never'

function NewDisplayForm({ spaces, initialSpace, onCreated, expireSession }: {
  spaces: Space[]
  initialSpace: string
  onCreated: (display: Display, showPairing: boolean) => void
  expireSession: () => void
}) {
  const [spaceId, setSpaceId] = useState(initialSpace)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string>()
  const mounted = useRef(true)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const name = String(new FormData(event.currentTarget).get('name')).trim()
    if (!name || !spaceId) {
      setError(name ? 'Choose the Space that will contain this display.' : 'Enter a display name.')
      return
    }
    setPending(true)
    setError(undefined)
    try {
      const display = await registerDisplay(spaceId, name)
      onCreated(display, mounted.current)
    } catch (cause) {
      if (signedOut(cause)) expireSession()
      else if (mounted.current) setError(requestMessage(cause, 'Haku couldn’t confirm creation. Refresh Displays and check whether it was created before trying again.'))
    } finally {
      if (mounted.current) setPending(false)
    }
  }

  return (
    <>
      <DialogHeader><DialogTitle>New display</DialogTitle><DialogDescription>Name the screen. You can pair a browser next.</DialogDescription></DialogHeader>
      <form onSubmit={event => void create(event)} className="space-y-5">
        {Boolean(error) && <Alert variant="destructive"><AlertTitle>Couldn’t create the display</AlertTitle><AlertDescription>{error}</AlertDescription></Alert>}
        <div className="grid gap-2">
          <label htmlFor="new-display-name" className="font-mono text-studio-label text-text-secondary uppercase">Display name</label>
          <Input id="new-display-name" name="name" required maxLength={120} placeholder="Desk clock" aria-describedby="display-name-help" />
          <p id="display-name-help" className="text-studio-caption text-text-secondary">Shown in Studio. Renaming never changes the launch address.</p>
        </div>
        {!initialSpace && <div className="grid gap-2">
          <span id="new-display-space" className="font-mono text-studio-label text-text-secondary uppercase">Space</span>
          <Select items={spaces.map(space => ({ label: space.name, value: space.id }))} value={spaceId || null} onValueChange={value => setSpaceId(value ?? '')}>
            <SelectTrigger className="w-full" aria-labelledby="new-display-space" aria-required="true"><SelectValue placeholder="Choose a Space" /></SelectTrigger>
            <SelectContent>{spaces.map(space => <SelectItem key={space.id} value={space.id}>{space.name}</SelectItem>)}</SelectContent>
          </Select>
        </div>}
        <DialogFooter>
          <DialogClose render={<Button variant="secondary" />}>Cancel</DialogClose>
          <Button type="submit" loading={pending}>Create display</Button>
        </DialogFooter>
      </form>
    </>
  )
}

export function Displays({ account, expireSession }: { account: Account; expireSession: () => void }) {
  const { data, pending, error, refresh } = useRead(loadFleet, expireSession, mergeFleet)
  const [params, setParams] = useSearchParams()
  const [ascending, setAscending] = useState(true)
  const [mobileTool, setMobileTool] = useState<'search' | 'filter'>()
  const [createOpen, setCreateOpen] = useState(false)
  const pairing = usePairing(expireSession)
  const navigate = useNavigate()
  const searchInput = useRef<HTMLInputElement>(null)
  const modalOpener = useRef<HTMLElement>(null)
  const spaces = data?.spaces ?? []
  const spaceById = new Map(spaces.map(space => [space.id, space.name]))
  const requestedSpace = params.get('space') ?? ALL_SPACES
  const spaceId = spaceById.has(requestedSpace) ? requestedSpace : ALL_SPACES
  const search = params.get('q') ?? ''
  const hasFilters = Boolean(search.trim()) || spaceId !== ALL_SPACES
  const rows = (data?.displays ?? []).filter(display =>
    (spaceId === ALL_SPACES || display.spaceId === spaceId) && display.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
  ).sort((a, b) => (ascending ? 1 : -1) * a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
  const fullFailure = Boolean(error && !data) || Boolean(data?.failedSpaces.length && !data.displays.length)

  useEffect(() => {
    function shortcut(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'k' || event.defaultPrevented) return
      if (document.querySelector('[aria-modal="true"]')) return
      event.preventDefault()
      setMobileTool('search')
      requestAnimationFrame(() => searchInput.current?.focus())
    }
    document.addEventListener('keydown', shortcut)
    return () => document.removeEventListener('keydown', shortcut)
  }, [])

  function updateFilter(key: 'q' | 'space', value: string) {
    const next = new URLSearchParams(params)
    if (value && (key !== 'space' || value !== ALL_SPACES)) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }

  function openCreate(event: React.MouseEvent<HTMLElement>) {
    modalOpener.current = event.currentTarget
    setCreateOpen(true)
  }

  function closeModal() {
    setCreateOpen(false)
    pairing.close()
  }

  function openDetails(display: Display) {
    closeModal()
    navigate(displayRoute(display.id), { state: { fleetSearch: location.search } })
  }

  function onCreated(display: Display, showPairing: boolean) {
    refresh()
    if (showPairing) {
      pairing.issue(display)
      setCreateOpen(false)
    }
  }

  const createButton = <OwnerAction role={account.role} onClick={openCreate} disabled={!spaces.length} className="max-md:h-10">
    <HugeiconsIcon icon={Add01Icon} aria-hidden="true" />New display
  </OwnerAction>
  const empty = fullFailure ? <EmptyState kind="error" title="Displays couldn’t load" description={requestMessage(error, 'Check the Haku server connection and try again.')} action={<Button onClick={refresh}>Retry loading</Button>} />
    : hasFilters ? <EmptyState kind="no-results" title="No matching displays" description="Try a different search or Space." action={<Button variant="secondary" onClick={() => setParams({}, { replace: true })}>Clear filters</Button>} />
      : <EmptyState title="No displays yet" description={account.role === 'owner' ? 'Create a display, then pair a browser to it with a link or QR code.' : 'Displays in your assigned Spaces will appear here.'} action={account.role === 'owner' && spaces.length > 0 ? createButton : undefined} />

  const detailsTarget = (display: Display) => <Link to={displayRoute(display.id)} state={{ fleetSearch: location.search }} title={display.name} className="block truncate hover:underline">{display.name}</Link>
  const status = (display: Display) => display.activeRevisionId ? <StatusBadge tone="success">Published</StatusBadge> : <StatusBadge>Draft</StatusBadge>
  const rowActions = (display: Display) => <DropdownMenu>
    <DropdownMenuTrigger render={<IconButton label={`Actions for ${display.name}`} size="icon-lg" />}><HugeiconsIcon icon={MoreVerticalIcon} aria-hidden="true" /></DropdownMenuTrigger>
    <DropdownMenuContent align="end"><DropdownMenuItem onClick={() => openDetails(display)}>View display details</DropdownMenuItem></DropdownMenuContent>
  </DropdownMenu>

  return (
    <>
      <PageInsets className="space-y-5 py-5 md:space-y-6 md:py-7">
        <PageHeader title="Displays" description="Screens you pair with Haku. Each display belongs to one Space." />
        <Toolbar
          filters={<>
            <div className="flex gap-2 md:hidden">
              <IconButton label="Search displays" variant="secondary" size="icon-lg" aria-expanded={mobileTool === 'search'} onClick={() => {
                setMobileTool(mobileTool === 'search' ? undefined : 'search')
                if (mobileTool !== 'search') requestAnimationFrame(() => searchInput.current?.focus())
              }}><HugeiconsIcon icon={Search01Icon} aria-hidden="true" /></IconButton>
              <IconButton label="Filter by Space" variant="secondary" size="icon-lg" aria-expanded={mobileTool === 'filter'} onClick={() => setMobileTool(mobileTool === 'filter' ? undefined : 'filter')}><HugeiconsIcon icon={FilterIcon} aria-hidden="true" /></IconButton>
              <IconButton label="Refresh displays" variant="secondary" size="icon-lg" disabled={pending} onClick={refresh}><HugeiconsIcon icon={RefreshIcon} aria-hidden="true" /></IconButton>
            </div>
            <div className={cn('max-md:order-last max-md:basis-full', mobileTool !== 'filter' && 'hidden md:block')}>
              <Select
                items={[{ value: ALL_SPACES, label: 'Space: All' }, ...spaces.map(space => ({ value: space.id, label: space.name }))]}
                value={spaceId} onValueChange={value => updateFilter('space', value ?? ALL_SPACES)}
              >
                <SelectTrigger aria-label="Filter displays by Space" className="w-full md:w-48"><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value={ALL_SPACES}>Space: All</SelectItem>{spaces.map(space => <SelectItem key={space.id} value={space.id}>{space.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </>}
          search={<>
            <div className={cn('relative min-w-0 max-md:order-last max-md:basis-full md:w-52 lg:w-80', mobileTool !== 'search' && 'hidden md:block')}>
              <HugeiconsIcon icon={Search01Icon} size={16} className="pointer-events-none absolute top-2 left-2 text-text-secondary" aria-hidden="true" />
              <Input ref={searchInput} type="search" aria-label="Search displays" placeholder="Search displays" value={search} onChange={event => updateFilter('q', event.currentTarget.value)} className="pl-8 pr-10" />
              <Kbd className="pointer-events-none absolute top-1.5 right-2 hidden lg:flex" aria-hidden="true">⌘K</Kbd>
            </div>
            <div className="hidden md:block"><IconButton label="Refresh displays" variant="secondary" disabled={pending} onClick={refresh}><HugeiconsIcon icon={RefreshIcon} aria-hidden="true" /></IconButton></div>
          </>}
          actions={(rows.length > 0 || pending || hasFilters || account.role === 'editor') ? createButton : undefined}
        />
        {(Boolean(error && data) || Boolean(data?.failedSpaces.length && !fullFailure)) && <Alert variant="warning" role="status">
          <AlertTitle>Some displays couldn’t refresh</AlertTitle>
          <AlertDescription>{data?.failedSpaces.length ? `Refresh to retry ${data.failedSpaces.map(space => space.name).join(', ')}.` : requestMessage(error, 'Showing the last loaded displays. Refresh to try again.')}</AlertDescription>
        </Alert>}
      </PageInsets>
      <FleetTable label="Displays" loading={pending && !data} empty={rows.length === 0 ? empty : undefined}
        columns={[
          { key: 'name', label: <button type="button" className="inline-flex items-center gap-1 uppercase" onClick={() => setAscending(!ascending)}>Name <HugeiconsIcon icon={ArrowDown01Icon} size={14} className={ascending ? undefined : 'rotate-180'} aria-hidden="true" /></button>, sort: ascending ? 'ascending' : 'descending' },
          { key: 'space', label: 'Space', className: 'w-1/5' },
          { key: 'published', label: 'Published', className: 'w-1/5' },
          { key: 'seen', label: 'Last seen', className: 'w-1/5' },
          { key: 'actions', label: <span className="sr-only">Actions</span>, className: 'w-16 lg:w-24' },
        ]}
        desktop={rows.map(display => <FleetRow key={display.id}>
          <TableCell>{detailsTarget(display)}</TableCell>
          <TableCell className="truncate" title={spaceById.get(display.spaceId)}>{spaceById.get(display.spaceId) ?? '—'}</TableCell>
          <TableCell>{status(display)}</TableCell>
          <TableCell className="truncate text-text-secondary" title={lastSeen(display.lastSeenAt)}>{lastSeen(display.lastSeenAt)}</TableCell>
          <TableCell className="text-right">{rowActions(display)}</TableCell>
        </FleetRow>)}
        mobile={rows.map(display => <MobileListRow key={display.id} name={detailsTarget(display)} meta={`${spaceById.get(display.spaceId) ?? 'Space unavailable'} · ${display.lastSeenAt ? lastSeen(display.lastSeenAt) : 'Never seen'}`} status={status(display)} actions={rowActions(display)} />)}
      />
      <Dialog open={createOpen || Boolean(pairing.attempt)} onOpenChange={open => { if (!open) closeModal() }}>
        <ResponsiveDialogContent finalFocus={() => modalOpener.current} className={pairing.attempt ? 'md:max-w-[37.5rem]' : undefined}>
          {pairing.attempt ? <PairingContent
            attempt={pairing.attempt} retry={() => pairing.issue(pairing.attempt!.display)} close={closeModal}
            complete={() => openDetails(pairing.attempt!.display)} refresh={refresh} expireSession={expireSession}
          /> : <NewDisplayForm spaces={spaces} initialSpace={spaceId !== ALL_SPACES ? spaceId : spaces.length === 1 ? spaces[0].id : ''} onCreated={onCreated} expireSession={expireSession} />}
        </ResponsiveDialogContent>
      </Dialog>
    </>
  )
}
