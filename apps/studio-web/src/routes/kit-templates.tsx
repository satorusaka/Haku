import { useState } from "react"
import { useSearchParams } from "react-router"
import { Add01Icon, Delete02Icon, InformationCircleIcon, MoreVerticalIcon, QrCodeIcon, Tv01Icon } from "@hugeicons/core-free-icons"

import { Card } from "@/components/haku/card"
import { EmptyState } from "@/components/haku/empty-state"
import { KeyValueList, KeyValueRow } from "@/components/haku/key-value"
import { OwnerAction } from "@/components/haku/owner-only"
import { PageHeader } from "@/components/haku/page-header"
import { ResponsiveDialog } from "@/components/haku/responsive-dialog"
import { Toolbar } from "@/components/haku/toolbar"
import { Icon } from "@/components/icon"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { sampleDisplays, sampleNow, spaceName, type SampleDisplay } from "@/fixtures/sample"
import { relativeTime } from "@/lib/format"
import { SessionProvider } from "@/session/session"
import { AppShell } from "@/shell/app-shell"
import { DataTable, type Column, type DataTableState } from "@/templates/data-table"
import { DetailGrid, DetailPage, TablePage } from "@/templates/pages"
import { SideSheet } from "@/templates/side-sheet"

const owner = { id: "00000000-0000-4000-8000-00000000000a", username: "kai", role: "owner" as const }

const columns: Column<SampleDisplay>[] = [
  {
    id: "name",
    header: "Name",
    sortValue: d => d.name,
    className: "w-[40%]",
    cell: d => <span className="block truncate">{d.name}</span>,
  },
  {
    id: "space",
    header: "Space",
    sortValue: d => spaceName(d.spaceId),
    cell: d => <span className="block truncate">{spaceName(d.spaceId)}</span>,
  },
  {
    id: "published",
    header: "Published",
    sortValue: d => (d.activeRevisionId ? 1 : 0),
    cell: d => (d.activeRevisionId ? <Badge tone="success">Published</Badge> : <Badge>Not published</Badge>),
  },
  {
    id: "last-seen",
    header: "Last seen",
    sortValue: d => (d.lastSeenAt ? -new Date(d.lastSeenAt).getTime() : Number.MAX_SAFE_INTEGER),
    cell: d => <span className="block truncate text-text-secondary">{relativeTime(d.lastSeenAt, sampleNow)}</span>,
  },
]

function RowMenu({ display }: { display: SampleDisplay }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-m" aria-label={`Actions for ${display.name}`} />}>
        <Icon icon={MoreVerticalIcon} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuItem>
          <Icon icon={InformationCircleIcon} />
          View display details
        </DropdownMenuItem>
        <DropdownMenuItem>
          <Icon icon={QrCodeIcon} />
          Pair display
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive">
          <Icon icon={Delete02Icon} />
          Retire display
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function TableTemplate({ state }: { state: DataTableState }) {
  const [query, setQuery] = useState(state === "no-results" ? "kitchn" : "")
  const [dialog, setDialog] = useState(false)
  const rows = state === "ready" || state === "loading" ? sampleDisplays : []
  return (
    <TablePage
      header={
        <PageHeader
          title="Displays"
          description="Screens you pair with Haku. Each display belongs to one Space."
          learnMoreHref="https://github.com/satorusaka/Haku/blob/main/docs/architecture/display-system.md"
        />
      }
      toolbar={
        state === "empty" ? null : (
          <Toolbar
            search={{ value: query, onChange: setQuery, placeholder: "Search displays", label: "Search displays" }}
            onRefresh={() => {}}
            refreshing={state === "loading"}
            primary={
              <OwnerAction action="create displays">
                <Button onClick={() => setDialog(true)}>
                  <Icon icon={Add01Icon} />
                  New display
                </Button>
              </OwnerAction>
            }
          />
        )
      }
    >
      <DataTable
        label="Displays"
        columns={columns}
        rows={rows}
        rowKey={d => d.id}
        state={state}
        initialSort={{ id: "name", direction: "ascending" }}
        rowActions={d => <RowMenu display={d} />}
        mobileRow={d => ({
          title: d.name,
          meta: `${spaceName(d.spaceId)} · ${relativeTime(d.lastSeenAt, sampleNow)}`,
          status: d.activeRevisionId ? <Badge tone="success">Published</Badge> : <Badge>Not published</Badge>,
          to: `/__kit/templates?page=detail`,
        })}
        emptyState={
          state === "empty" ? (
            <EmptyState
              icon={Tv01Icon}
              title="No displays yet"
              description="Create a display, then pair a browser to it with a link or QR code."
              action={
                <Button onClick={() => setDialog(true)}>
                  <Icon icon={Add01Icon} />
                  New display
                </Button>
              }
            />
          ) : state === "no-results" ? (
            <EmptyState
              variant="no-results"
              title={`No displays match “${query}”`}
              description="Check the spelling or clear the filters."
              action={
                <Button variant="secondary" onClick={() => setQuery("")}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              variant="error"
              title="Couldn’t load displays"
              description="Haku didn’t respond. Nothing was lost."
              action={<Button variant="secondary">Try again</Button>}
            />
          )
        }
      />
      <ResponsiveDialog
        open={dialog}
        onOpenChange={setDialog}
        title="New display"
        description="Name the screen. You can pair a browser next."
        footer={
          <>
            <Button variant="secondary" onClick={() => setDialog(false)}>
              Cancel
            </Button>
            <Button onClick={() => setDialog(false)}>Create display</Button>
          </>
        }
      >
        <Field>
          <FieldLabel htmlFor="template-display-name">Display name</FieldLabel>
          <Input id="template-display-name" defaultValue="Desk clock" />
          <FieldDescription>Shown in Studio. Renaming never changes the launch address.</FieldDescription>
        </Field>
      </ResponsiveDialog>
    </TablePage>
  )
}

function DetailTemplate() {
  const [sheet, setSheet] = useState(false)
  return (
    <>
      <DetailPage
        header={
          <PageHeader
            title="Kitchen panel"
            meta="Landscape · 800 × 480 · 10 × 6 · Kitchen"
            actions={
              <>
                <Button variant="secondary" onClick={() => setSheet(true)}>
                  Rename
                </Button>
                <Button>Open display</Button>
              </>
            }
          />
        }
        tabs={[
          { id: "overview", label: "Overview" },
          { id: "controls", label: "Controls" },
          { id: "pages", label: "Pages" },
          { id: "diagnostics", label: "Diagnostics" },
        ]}
      >
        {tab =>
          tab === "overview" ? (
            <DetailGrid
              main={
                <Card title="Status">
                  <KeyValueList>
                    <KeyValueRow label="Space">Kitchen</KeyValueRow>
                    <KeyValueRow label="Published">
                      <Badge tone="success">Published</Badge>
                    </KeyValueRow>
                    <KeyValueRow label="Last seen">Just now</KeyValueRow>
                    <KeyValueRow label="Profile" mono>
                      800 × 480 · landscape · 10 × 6
                    </KeyValueRow>
                    <KeyValueRow label="Pages">4 pages · Home is Today</KeyValueRow>
                  </KeyValueList>
                </Card>
              }
              aside={
                <Card
                  title="Pairing"
                  footer={
                    <Button variant="secondary" size="s">
                      <Icon icon={QrCodeIcon} />
                      Pair replacement
                    </Button>
                  }
                >
                  <KeyValueList>
                    <KeyValueRow label="Status">
                      <Badge tone="success">Paired</Badge>
                    </KeyValueRow>
                    <KeyValueRow label="Paired since">12 Nov 2026</KeyValueRow>
                    <KeyValueRow label="Launch URL" mono>
                      /display/0f8e2c1a-7d4b-4e55-9a77-3f1c2b9d6e10
                    </KeyValueRow>
                  </KeyValueList>
                </Card>
              }
            />
          ) : (
            <EmptyState title="Comes with its own slice" description="This tab is a placeholder in the template." headingLevel={2} />
          )
        }
      </DetailPage>
      <SideSheet
        open={sheet}
        onOpenChange={setSheet}
        title="Rename Kitchen panel"
        description="Changes apply to this display only."
        footer={
          <>
            <Button variant="secondary" onClick={() => setSheet(false)}>
              Cancel
            </Button>
            <Button onClick={() => setSheet(false)}>Save changes</Button>
          </>
        }
      >
        <Field>
          <FieldLabel htmlFor="template-rename">Name</FieldLabel>
          <Input id="template-rename" defaultValue="Kitchen panel" />
          <FieldDescription>Shown in Studio only.</FieldDescription>
        </Field>
      </SideSheet>
    </>
  )
}

/** /__kit/templates?page=table|detail&state=ready|loading|empty|no-results|error */
export default function KitTemplates() {
  const [params] = useSearchParams()
  const page = params.get("page") === "detail" ? "detail" : "table"
  const state = (["ready", "loading", "empty", "no-results", "error"] as const).find(s => s === params.get("state")) ?? "ready"
  return (
    <SessionProvider value={{ account: owner, signOut: () => {} }}>
      <AppShell
        preview
        serverStatus="online"
        activeNav="displays"
        counts={{ displays: state === "empty" ? undefined : 4 }}
        crumbs={
          page === "detail"
            ? [{ label: "Displays", to: "/__kit/templates" }, { label: "Kitchen panel" }]
            : [{ label: "Haku" }, { label: "Displays" }]
        }
      >
        {page === "detail" ? <DetailTemplate /> : <TableTemplate state={state} />}
      </AppShell>
    </SessionProvider>
  )
}
