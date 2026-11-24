import { OwnerAction, StudioShell } from '@studio/components/shell'
import { PageHeader } from '@studio/components/studio'

export function KitShell() {
  const params = new URLSearchParams(location.search)
  const role = params.get('role') === 'editor' ? 'editor' : 'owner'
  const editor = params.get('layout') === 'editor'
  const kitUrl = `${import.meta.env.BASE_URL}__kit/shell`

  return (
    <StudioShell
      account={{ username: role === 'owner' ? 'kai' : 'mika', role }}
      displaysHref={kitUrl}
      displayCount={4}
      health="ready"
      editorTitle={editor ? 'Kitchen panel' : undefined}
      fixture
    >
      <div className="space-y-6 px-4 py-7 md:px-8 lg:px-10">
        <PageHeader
          title={editor ? 'Kitchen panel' : 'Displays'}
          description={editor ? undefined : 'Screens you pair with Haku. Each display belongs to one Space.'}
          actions={editor ? undefined : <OwnerAction role={role}>New display</OwnerAction>}
        />
        <nav aria-label="Shell examples" className="flex flex-wrap gap-4 text-studio-small text-accent-text">
          <a className="underline underline-offset-4" href={kitUrl}>Owner view</a>
          <a className="underline underline-offset-4" href={`${kitUrl}?role=editor`}>Editor view</a>
          <a className="underline underline-offset-4" href={`${kitUrl}?layout=editor`}>Editor top bar</a>
        </nav>
      </div>
    </StudioShell>
  )
}
