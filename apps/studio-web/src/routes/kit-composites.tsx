import { useState } from "react"
import { Add01Icon, Delete02Icon, MoreVerticalIcon, QrCodeIcon, Tv01Icon } from "@hugeicons/core-free-icons"

import { Card } from "@/components/haku/card"
import { CopyField } from "@/components/haku/copy-field"
import { EmptyState } from "@/components/haku/empty-state"
import { KeyValueList, KeyValueRow } from "@/components/haku/key-value"
import { HakuLogo } from "@/components/haku/logo"
import { MobileListRow } from "@/components/haku/mobile-list-row"
import { PageHeader } from "@/components/haku/page-header"
import { QrCode } from "@/components/haku/qr-code"
import { ResponsiveDialog } from "@/components/haku/responsive-dialog"
import { Segmented } from "@/components/haku/segmented"
import { Toolbar } from "@/components/haku/toolbar"
import { Icon } from "@/components/icon"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { KitSection } from "@/routes/kit-primitives"

const samplePairingUrl = "https://haku.example/display/0f8e2c1a-7d4b-4e55-9a77-3f1c2b9d6e10#pair=7Q4M-NV2K-81XD-QF6T"
const spaces = [
  { value: "all", label: "All Spaces" },
  { value: "home", label: "Home" },
  { value: "kitchen", label: "Kitchen" },
  { value: "studio-flat", label: "Studio flat" },
]

export function KitComposites() {
  const [query, setQuery] = useState("")
  const [space, setSpace] = useState("all")
  const [view, setView] = useState<"live" | "draft">("live")
  const [dialogOpen, setDialogOpen] = useState(false)

  return (
    <>
      <KitSection title="Brand and status" description="The four-dot mark (D6), status badges in every tone, and the segmented control.">
        <div className="flex flex-wrap items-center gap-6">
          <HakuLogo />
          <div className="flex flex-wrap gap-2">
            <Badge tone="success">Paired</Badge>
            <Badge>Unpaired</Badge>
            <Badge tone="accent">3 changes</Badge>
            <Badge tone="warning">Stale</Badge>
            <Badge tone="danger">Failed</Badge>
            <Badge tone="info">Pending</Badge>
          </div>
          <Segmented
            label="Publication view"
            value={view}
            onValueChange={setView}
            options={[
              { value: "live", label: "Live" },
              { value: "draft", label: "Draft" },
            ]}
          />
        </div>
      </KitSection>

      <KitSection title="Page header and toolbar" description="Title, one-line description with Learn more, then search (⌘K), filters, refresh and the primary action. Below 768 px they collapse to icon buttons.">
        <div className="grid gap-6">
          <PageHeader
            title="Displays"
            description="Screens you pair with Haku. Each display belongs to one Space."
            learnMoreHref="https://github.com/satorusaka/Haku/blob/main/docs/architecture/display-system.md"
          />
          <Toolbar
            search={{ value: query, onChange: setQuery, placeholder: "Search displays", label: "Search displays" }}
            filters={
              <Select items={spaces} value={space} onValueChange={value => setSpace(value ?? "all")}>
                <SelectTrigger aria-label="Space" className="w-full md:w-48">
                  <span className="text-text-secondary">Space:</span>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {spaces.map(item => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            }
            activeFilters={space === "all" ? 0 : 1}
            onRefresh={() => {}}
            primary={
              <Button>
                <Icon icon={Add01Icon} />
                New display
              </Button>
            }
          />
          <PageHeader
            title="Kitchen panel"
            meta="Landscape · 800 × 480 · 10 × 6 · Kitchen"
            actions={
              <>
                <Button variant="secondary">Open display</Button>
                <Button>Open editor</Button>
              </>
            }
          />
        </div>
      </KitSection>

      <KitSection title="Cards and key-value rows" description="Header row with an optional action, divider, then 44 px key-value rows. Values never wrap; labels truncate.">
        <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
          <Card title="Status">
            <KeyValueList>
              <KeyValueRow label="Space">Kitchen</KeyValueRow>
              <KeyValueRow label="Published" meta="21 Nov, 09:40">
                <Badge tone="success">Published</Badge>
              </KeyValueRow>
              <KeyValueRow label="Last seen">Just now</KeyValueRow>
              <KeyValueRow label="Profile" mono>
                800 × 480 · landscape · 10 × 6
              </KeyValueRow>
              <KeyValueRow label="A label long enough to need truncating on one line">
                A value that is far too long to fit and so ends in an ellipsis instead of wrapping
              </KeyValueRow>
            </KeyValueList>
          </Card>
          <Card
            title="Pairing"
            description="The browser this display runs in."
            footer={
              <>
                <Button variant="secondary" size="s">
                  <Icon icon={QrCodeIcon} />
                  Pair replacement
                </Button>
                <Button variant="danger" size="s" disabled>
                  <Icon icon={Delete02Icon} />
                  Revoke pairing
                </Button>
              </>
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
        </div>
      </KitSection>

      <KitSection title="Copy field and QR code" description="A real, scannable SVG code for the pairing link, rendered offline, next to its copy field.">
        <div className="flex max-w-2xl flex-col gap-5 sm:flex-row sm:items-start">
          <QrCode value={samplePairingUrl} label="QR code for the pairing link" className="w-40 shrink-0" />
          <Field className="min-w-0 flex-1">
            <FieldLabel htmlFor="kit-pairing-link">Pairing link</FieldLabel>
            <CopyField id="kit-pairing-link" value={samplePairingUrl} name="pairing link" />
            <FieldDescription>Works once. Expires at 14:32.</FieldDescription>
          </Field>
        </div>
      </KitSection>

      <KitSection title="Empty states" description="Empty, No results and Error: a short reason and one action.">
        <div className="grid gap-4 md:grid-cols-3">
          <EmptyState
            icon={Tv01Icon}
            title="No displays yet"
            description="Create a display, then pair a browser to it."
            headingLevel={3}
            action={
              <Button>
                <Icon icon={Add01Icon} />
                New display
              </Button>
            }
          />
          <EmptyState
            variant="no-results"
            title="No displays match “kitchn”"
            description="Check the spelling or clear the filters."
            headingLevel={3}
            action={<Button variant="secondary">Clear filters</Button>}
          />
          <EmptyState
            variant="error"
            title="Couldn’t load displays"
            description="Haku didn’t respond. Nothing was lost."
            headingLevel={3}
            action={<Button variant="secondary">Try again</Button>}
          />
        </div>
      </KitSection>

      <KitSection title="Mobile list rows and responsive dialog" description="Rows replace tables below 768 px. The dialog becomes a bottom sheet on phones.">
        <div className="grid gap-6 md:grid-cols-2">
          <ul className="overflow-hidden rounded-lg border border-border-default">
            {[
              { name: "Kitchen panel", meta: "Kitchen · Published · Just now", tone: "success" as const, status: "Published" },
              { name: "Hallway clock", meta: "Home · Published · 3 h ago", tone: "success" as const, status: "Published" },
              { name: "Desk clock", meta: "Studio flat · Never seen", tone: "neutral" as const, status: "Unpaired" },
            ].map(row => (
              <MobileListRow
                key={row.name}
                title={row.name}
                meta={row.meta}
                to="/__kit"
                className="last:border-b-0"
                status={<Badge tone={row.tone}>{row.status}</Badge>}
                actions={
                  <Button variant="ghost" size="icon-m" aria-label={`Actions for ${row.name}`}>
                    <Icon icon={MoreVerticalIcon} />
                  </Button>
                }
              />
            ))}
          </ul>
          <div>
            <Button variant="secondary" onClick={() => setDialogOpen(true)}>
              Open responsive dialog
            </Button>
            <ResponsiveDialog
              open={dialogOpen}
              onOpenChange={setDialogOpen}
              title="New display"
              description="Name the screen. You can pair a browser next."
              footer={
                <>
                  <Button variant="secondary" onClick={() => setDialogOpen(false)}>
                    Cancel
                  </Button>
                  <Button onClick={() => setDialogOpen(false)}>Create display</Button>
                </>
              }
            >
              <Field>
                <FieldLabel htmlFor="kit-responsive-name">Display name</FieldLabel>
                <Input id="kit-responsive-name" defaultValue="Desk clock" />
                <FieldDescription>Shown in Studio. Renaming never changes the launch address.</FieldDescription>
              </Field>
            </ResponsiveDialog>
          </div>
        </div>
      </KitSection>
    </>
  )
}
