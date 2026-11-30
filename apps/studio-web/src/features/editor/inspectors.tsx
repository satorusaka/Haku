import type { ReactNode } from "react"
import type { GridProfile, Orientation, V1Configuration } from "@haku/contracts"
import { BulbIcon, DashboardSquare01Icon, GridViewIcon, Home01Icon, Image01Icon, Maximize01Icon, PaintBoardIcon, Rotate01Icon, Settings02Icon } from "@hugeicons/core-free-icons"
import type { IconSvgElement } from "@hugeicons/react"
import { StudioIcon } from "@/components/haku/icon"
import { Button } from "@/components/ui/button"
import { Field, FieldLabel } from "@/components/ui/field"
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "@/components/ui/select"
import { orientationLabel, type DraftWidget, type EditorPage } from "./model"
import { findPlacement } from "./placement"
import { widgetName } from "./widget-inspector"
import { isLight, type WidgetCatalog } from "./catalog"
import { ScreenControls } from "./screen-inspector"
import type { Screen } from "./screen"

export type DisplaySettingsEntry = { summary: string | null; open: () => void }

export const inspectorLabel = "font-mono text-xs/4 font-normal tracking-wider text-haku-secondary uppercase sm:text-xs/4"

function InspectorSection({ title, children }: { title: string; children: ReactNode }) {
  return <section aria-label={title} className="grid gap-1.5">
    <h3 className={inspectorLabel}>{title}</h3>
    {children}
  </section>
}

/** A read-only property row: icon, label and value. */
function Property({ icon, label, value }: { icon: IconSvgElement; label: string; value: ReactNode }) {
  return <div className="flex min-h-8 items-center gap-2.5 text-sm">
    <StudioIcon icon={icon} className="size-4 shrink-0 text-haku-secondary" />
    <span className="text-haku-secondary">{label}</span>
    <span className="ms-auto truncate text-end font-mono text-xs">{value}</span>
  </div>
}

/** A selectable row in an inspector list, with a leading icon and an optional trailing note. */
function ListRow({ icon, label, note, current, onClick }: { icon: IconSvgElement; label: string; note?: ReactNode; current?: boolean; onClick: () => void }) {
  return <Button variant={current ? "secondary" : "ghost"} className="w-full justify-start gap-2.5 overflow-hidden px-2 font-normal"
    aria-current={current || undefined} onClick={onClick}>
    <StudioIcon icon={icon} className="text-haku-secondary" />
    <span className="truncate">{label}</span>
    {note && <span className="ms-auto shrink-0 text-xs text-haku-secondary">{note}</span>}
  </Button>
}

/** The inspector shown when nothing on the canvas is selected. */
export function DisplayInspector({ name, configuration, orientation, pages, onRevealPage, readOnly = true, reportedScreen, onChangeConfiguration, displaySettings }: {
  name: string
  configuration: V1Configuration
  orientation: Orientation
  pages: EditorPage[]
  onRevealPage: (id: string) => void
  readOnly?: boolean
  reportedScreen?: Screen | null
  onChangeConfiguration?: (configuration: V1Configuration) => void
  /** The display's look, such as "Dark · Solid", and how to open its settings. */
  displaySettings?: DisplaySettingsEntry
}) {
  const profile: GridProfile | undefined = configuration.profiles[orientation]
  const enabled = (["landscape", "portrait"] as const).filter(item => configuration.profiles[item])
  return <div className="grid gap-6 text-sm">
    <div>
      <h2 className="wrap-anywhere text-xl font-normal">{name}</h2>
      <p className="mt-1 font-mono text-xs text-haku-secondary">Display · {pages.length} {pages.length === 1 ? "page" : "pages"}</p>
    </div>
    <InspectorSection title="Display">
      <Property icon={Rotate01Icon} label="Orientation" value={enabled.map(item => orientationLabel[item]).join(" · ")} />
      {profile && !onChangeConfiguration && <Property icon={Maximize01Icon} label="Resolution" value={`${profile.widthCssPx} × ${profile.heightCssPx}`} />}
      {profile && <Property icon={GridViewIcon} label="Grid" value={`${profile.cols} × ${profile.rows}`} />}
    </InspectorSection>
    {onChangeConfiguration && <InspectorSection title="Screen">
      <div className="grid gap-3">
        <ScreenControls configuration={configuration} orientation={orientation} reportedScreen={reportedScreen} readOnly={readOnly}
          labelClassName="text-sm text-haku-secondary" onChange={onChangeConfiguration} />
      </div>
    </InspectorSection>}
    <InspectorSection title="Pages">
      <div role="group" aria-label="Pages" className="grid gap-0.5">{pages.map((page, index) => {
        const home = page.id === configuration.homePageId
        return <ListRow key={page.id} icon={home ? Home01Icon : DashboardSquare01Icon}
          label={`${String(index + 1).padStart(2, "0")}  ${page.name}`} note={home ? "Home" : undefined} onClick={() => onRevealPage(page.id)} />
      })}</div>
    </InspectorSection>
    <InspectorSection title="Appearance">
      <Property icon={Image01Icon} label="Background" value={<span className="text-haku-tertiary">Coming later</span>} />
      <Property icon={PaintBoardIcon} label="Display theme" value={displaySettings?.summary ?? <span className="text-haku-tertiary">—</span>} />
      {displaySettings && <Button variant="outline" size="sm" className="justify-self-start" onClick={displaySettings.open}>
        <StudioIcon icon={Settings02Icon} />Display settings…
      </Button>}
    </InspectorSection>
  </div>
}

/** The inspector shown when a page is selected. */
export function PageInspector({ page, index, profile, orientation, readOnly, catalog, onSelectWidget }: {
  page: EditorPage
  index: number
  profile?: GridProfile
  orientation: Orientation
  readOnly: boolean
  catalog: WidgetCatalog
  onSelectWidget: (widget: DraftWidget) => void
}) {
  const placed = page.layouts[orientation]?.placements.length ?? 0
  return <div className="grid gap-6 text-sm">
    <div>
      <h2 className="wrap-anywhere text-xl font-normal">{page.name}</h2>
      {profile && <p className="mt-1 font-mono text-xs text-haku-secondary">
        Page {String(index + 1).padStart(2, "0")} · Grid {profile.cols}×{profile.rows}{!placed && " · empty"}
      </p>}
    </div>
    <Field className="items-stretch gap-1.5">
      <FieldLabel id="editor-layout-label" className={inspectorLabel}>Layout</FieldLabel>
      <Select items={[{ value: "grid", label: "Grid" }]} value="grid" disabled={readOnly}>
        <SelectTrigger aria-labelledby="editor-layout-label"><SelectValue /></SelectTrigger>
        <SelectPopup alignItemWithTrigger={false}><SelectItem value="grid">Grid</SelectItem></SelectPopup>
      </Select>
    </Field>
    {page.widgets.length > 0 && <InspectorSection title="Widgets">
      <div role="group" aria-label="Widgets" className="grid gap-0.5">{page.widgets.map(widget =>
        <ListRow key={widget.id} icon={isLight(catalog.get(widget.definitionId)) ? BulbIcon : DashboardSquare01Icon} label={widgetName(widget)}
          note={findPlacement(page, orientation, widget.id) ? undefined : "Unplaced"} onClick={() => onSelectWidget(widget)} />)}
      </div>
    </InspectorSection>}
  </div>
}
