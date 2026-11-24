import { Add01Icon, MoreVerticalIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { Card, CopyField, EmptyState, IconButton, KeyValueRow, MobileListRow, PageHeader, StatusBadge, Toolbar } from '@studio/components/studio'
import { Button } from '@studio/components/ui/button'
import { Input } from '@studio/components/ui/input'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@studio/components/ui/dropdown-menu'
import { toast } from 'sonner'

const demoLink = 'https://haku.example/display/00000000-0000-4000-8000-000000000001#pair=fixture-only'

export function KitComposites() {
  return (
    <section className="space-y-6 border-t border-border-default py-8" aria-labelledby="kit-composites">
      <h2 id="kit-composites" className="text-studio-heading">Studio components</h2>
      <PageHeader breadcrumb="Home lab / Displays" title="Displays" description="Screens you pair with Haku. Each display belongs to one Space." />
      <Toolbar
        search={<Input aria-label="Search example displays" placeholder="Search displays" className="w-auto flex-1 sm:max-w-80" />}
        actions={<Button onClick={() => toast.info('New display selected')}><HugeiconsIcon icon={Add01Icon} aria-hidden="true" />New display</Button>}
      />
      <div className="grid min-w-0 gap-4 md:grid-cols-2">
        <Card title="Status">
          <dl>
            <KeyValueRow label="Pairing" value={<StatusBadge tone="success">Paired</StatusBadge>} />
            <KeyValueRow label="Space" value="Kitchen" />
            <KeyValueRow label="Launch address" value={demoLink} mono />
          </dl>
        </Card>
        <Card title="Pairing link"><div className="p-4"><CopyField label="Pairing link" value={demoLink} /></div></Card>
      </div>
      <ul aria-label="Example mobile display rows" className="max-w-96 border-y border-border-default">
        <MobileListRow
          name="Desk clock"
          meta="Kitchen · 800 × 480"
          status={<StatusBadge tone="success">Paired</StatusBadge>}
          actions={<DropdownMenu>
            <DropdownMenuTrigger render={<IconButton label="Actions for Desk clock" /> }><HugeiconsIcon icon={MoreVerticalIcon} aria-hidden="true" /></DropdownMenuTrigger>
            <DropdownMenuContent><DropdownMenuItem onClick={() => toast.info('Desk clock selected')}>View display details</DropdownMenuItem></DropdownMenuContent>
          </DropdownMenu>}
        />
      </ul>
      <div className="grid divide-y divide-border-default rounded-panel border border-border-default lg:grid-cols-3 lg:divide-x lg:divide-y-0">
        <EmptyState title="No displays yet" description="Create a display, then pair a browser to it with a link or QR code." action={<Button onClick={() => toast.info('New display selected')}>New display</Button>} />
        <EmptyState kind="no-results" title="No matching displays" description="Try a different search or Space." />
        <EmptyState kind="error" title="Displays couldn’t load" description="Check the server connection and try again." />
      </div>
    </section>
  )
}
