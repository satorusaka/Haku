import { useState } from 'react'
import { Add01Icon, ArrowDown01Icon, MoreVerticalIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { StudioShell } from '@studio/components/shell'
import { Card, EmptyState, IconButton, KeyValueRow, MobileListRow, PageHeader, StatusBadge, Toolbar } from '@studio/components/studio'
import { DetailColumns, FleetRow, FleetTable, PageInsets, ResponsiveDialogContent } from '@studio/components/templates'
import { Button } from '@studio/components/ui/button'
import { Dialog, DialogClose, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@studio/components/ui/dialog'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@studio/components/ui/dropdown-menu'
import { Input } from '@studio/components/ui/input'
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from '@studio/components/ui/sheet'
import { TableCell } from '@studio/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@studio/components/ui/tabs'

const templateUrl = `${import.meta.env.BASE_URL}__kit/templates`
const displays = [
  { name: 'Bedroom', space: 'Home', revision: 'r003' },
  { name: 'Hallway clock', space: 'Home', revision: 'r007' },
  { name: 'Kitchen panel', space: 'Kitchen', revision: 'r019' },
  { name: 'Office portrait', space: 'Studio flat', revision: 'r002' },
]

function ExampleDialog() {
  return <Dialog>
    <DialogTrigger render={<Button />}><HugeiconsIcon icon={Add01Icon} aria-hidden="true" />New display</DialogTrigger>
    <ResponsiveDialogContent>
      <DialogHeader><DialogTitle>New display</DialogTitle><DialogDescription>Name the screen. You can pair a browser next.</DialogDescription></DialogHeader>
      <label className="grid gap-2"><span className="font-mono text-studio-label text-text-secondary uppercase">Display name</span><Input defaultValue="Desk clock" /></label>
      <DialogFooter><DialogClose render={<Button variant="secondary" />}>Cancel</DialogClose><DialogClose render={<Button />}>Create display</DialogClose></DialogFooter>
    </ResponsiveDialogContent>
  </Dialog>
}

function TableExample() {
  const [query, setQuery] = useState('')
  const [ascending, setAscending] = useState(true)
  const state = new URLSearchParams(location.search).get('state')
  const rows = state === 'empty' ? [] : displays.filter(row => row.name.toLowerCase().includes(query.trim().toLowerCase()))
  if (!ascending) rows.reverse()
  const empty = query ? <EmptyState kind="no-results" title="No matching displays" description="Try a different search." action={<Button variant="secondary" onClick={() => setQuery('')}>Clear search</Button>} />
    : <EmptyState title="No displays yet" description="Create a display, then pair a browser to it with a link or QR code." action={<ExampleDialog />} />
  const rowActions = (name: string) => <DropdownMenu>
    <DropdownMenuTrigger render={<IconButton label={`Actions for ${name}`} />}><HugeiconsIcon icon={MoreVerticalIcon} aria-hidden="true" /></DropdownMenuTrigger>
    <DropdownMenuContent align="end"><DropdownMenuItem render={<a href={`${templateUrl}?view=detail`} />}>View display details</DropdownMenuItem></DropdownMenuContent>
  </DropdownMenu>
  return (
    <>
      <PageInsets className="space-y-6 py-7">
        <PageHeader title="Displays" description="Screens you pair with Haku. Each display belongs to one Space." />
        <Toolbar search={<Input className="w-auto flex-1 sm:max-w-80" aria-label="Search displays" placeholder="Search displays" value={query} onChange={event => setQuery(event.target.value)} />} actions={<ExampleDialog />} />
      </PageInsets>
      <FleetTable
        label="Displays" loading={state === 'loading'} empty={rows.length === 0 ? empty : undefined}
        columns={[
          { key: 'name', label: <button type="button" className="inline-flex items-center gap-1 uppercase" onClick={() => setAscending(!ascending)}>Name <HugeiconsIcon icon={ArrowDown01Icon} size={14} className={ascending ? undefined : 'rotate-180'} aria-hidden="true" /></button>, sort: ascending ? 'ascending' : 'descending' },
          { key: 'space', label: 'Space', className: 'w-1/5' },
          { key: 'published', label: 'Published', className: 'w-1/5' },
          { key: 'pairing', label: 'Pairing', className: 'w-1/6' },
          { key: 'actions', label: <span className="sr-only">Actions</span>, className: 'w-20' },
        ]}
        desktop={rows.map(row => <FleetRow key={row.name}>
          <TableCell><a className="block truncate hover:underline" href={`${templateUrl}?view=detail`}>{row.name}</a></TableCell>
          <TableCell className="truncate">{row.space}</TableCell>
          <TableCell className="font-mono">{row.revision}</TableCell>
          <TableCell><StatusBadge tone="success">Paired</StatusBadge></TableCell>
          <TableCell className="text-right">{rowActions(row.name)}</TableCell>
        </FleetRow>)}
        mobile={rows.map(row => <MobileListRow key={row.name} name={<a className="hover:underline" href={`${templateUrl}?view=detail`}>{row.name}</a>} meta={`${row.space} · ${row.revision}`} status={<StatusBadge tone="success">Paired</StatusBadge>} actions={rowActions(row.name)} />)}
      />
    </>
  )
}

function DetailExample() {
  return <PageInsets className="space-y-6 py-7">
    <PageHeader
      breadcrumb={<a href={templateUrl} className="hover:underline">Displays /</a>}
      title="Kitchen panel"
      description="Landscape · 800 × 480 · 10 × 6 · Kitchen"
      actions={<Sheet>
        <SheetTrigger render={<Button variant="secondary" />}>Open display profile</SheetTrigger>
        <SheetContent><SheetHeader><SheetTitle>Display profile</SheetTitle><SheetDescription>Landscape · 800 × 480 · 10 × 6</SheetDescription></SheetHeader><SheetFooter><SheetClose render={<Button variant="secondary" />}>Close profile</SheetClose></SheetFooter></SheetContent>
      </Sheet>}
    />
    <Tabs defaultValue="overview">
      <TabsList variant="line" className="h-10! w-full justify-start border-b border-border-default">
        <TabsTrigger value="overview">Overview</TabsTrigger><TabsTrigger value="pages">Pages</TabsTrigger>
      </TabsList>
      <TabsContent value="overview" className="mt-4">
        <DetailColumns
          main={<Card title="Status"><dl><KeyValueRow label="Connection" value={<StatusBadge tone="success">Online</StatusBadge>} /><KeyValueRow label="Profile" value="800 × 480 · landscape · 10 × 6" mono /><KeyValueRow label="Space" value="Kitchen" /></dl></Card>}
          side={<Card title="Pairing"><dl><KeyValueRow label="Status" value="Paired" /><KeyValueRow label="Paired since" value="12 Nov 2026" /><KeyValueRow label="Launch URL" value="/display/kitchen" mono /></dl></Card>}
        />
      </TabsContent>
      <TabsContent value="pages" className="mt-4"><Card title="Pages"><dl><KeyValueRow label="Home" value="Kitchen" /></dl></Card></TabsContent>
    </Tabs>
  </PageInsets>
}

export function KitTemplates() {
  const detail = new URLSearchParams(location.search).get('view') === 'detail'
  return <StudioShell account={{ username: 'kai', role: 'owner' }} displaysHref={templateUrl} displayCount={4} pageName={detail ? 'Kitchen panel' : 'Displays'} health="ready" fixture>
    {detail ? <DetailExample /> : <TableExample />}
  </StudioShell>
}
