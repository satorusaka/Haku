import { useId, type ReactNode } from "react"
import { InspectorSections } from "./inspector-sections"
import type { GridProfile, Orientation, V1Background, V1Configuration } from "@haku/contracts"
import {
  Add01Icon,
  ArrowRight01Icon,
  BulbIcon as LightbulbIcon,
  DashboardSquare01Icon as SquaresFourIcon,
  GridViewIcon as GridFourIcon,
  Image01Icon as ImageIcon,
  Maximize01Icon as CornersOutIcon,
  Rotate01Icon as DeviceRotateIcon,
} from "@hugeicons/core-free-icons"
import type { StudioGlyph } from "@/components/haku/icon"
import { StudioIcon } from "@/components/haku/icon"
import { Button } from "@/components/ui/button"
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "@/components/ui/select"
import { BackgroundPicker } from "@/features/backgrounds/background-picker"
import { describeBackground } from "@/features/backgrounds/backgrounds"
import { surfaceLabels } from "@/features/displays/display-settings"
import { orientationLabel, type DraftWidget, type EditorPage } from "./model"
import { findPlacement } from "./placement"
import { widgetName } from "./widget-inspector"
import { isLight, pageBackgroundOf, type WidgetCatalog } from "./catalog"
import { LayoutsControl, PageZoomControl, ScreenControls } from "./screen-inspector"
import { InspectorCard, inspectorList, PageCards } from "./page-cards"
import type { Screen } from "./screen"

/**
 * The display's settings the editor shows: a summary of its look and how to open the settings sheet, where they save
 * right away rather than waiting for publishing.
 */
export type DisplaySettingsEntry = { summary: string | null; open: () => void; background?: V1Background | null }
/** What the background picker needs from the display's settings to preview shaders in the key colour. */
export type PreviewStyle = { keyColor: string; appearance: "light" | "dark"; surface: "solid" | "glass"; rendering: "fullColor" | "tinted" }
const fallbackPreview: PreviewStyle = { keyColor: "#54d8f4", appearance: "dark", surface: "solid", rendering: "fullColor" }
const renderingLabels = { fullColor: "Full colour", tinted: "Tinted" } as const

/** The background's summary, then the picker when it can be edited. */
function BackgroundEditor({ value, noneLabel, summaryNone = noneLabel, preview, readOnly, onChange }: {
  value: V1Background | null; noneLabel: string; summaryNone?: string; preview: PreviewStyle; readOnly: boolean; onChange?: (value: V1Background | null) => void
}) {
  return <div className="grid gap-3">
    {(!onChange || readOnly) && <Property icon={ImageIcon} label="Background" value={describeBackground(value, summaryNone)} />}
    {onChange && !readOnly && <BackgroundPicker value={value} noneLabel={noneLabel} keyColor={preview.keyColor} appearance={preview.appearance} onChange={onChange} />}
  </div>
}

/** A page override: the display's value, or one chosen for this page. */
function Override<T extends string>({ label, value, inherited, options, readOnly, onChange }: {
  label: string; value: T | undefined; inherited: T; options: Record<T, string>; readOnly: boolean; onChange: (value: T | undefined) => void
}) {
  const id = useId()
  const current = value ?? "display"
  const items = [{ value: "display", label: `Display · ${options[inherited]}` },
    ...(Object.keys(options) as T[]).map(item => ({ value: item as string, label: options[item] }))]
  return <InspectorRow label={label} id={id}>
    <Select items={items} value={current} disabled={readOnly}
      onValueChange={picked => { if (picked && picked !== current) onChange(picked === "display" ? undefined : picked as T) }}>
      <SelectTrigger aria-labelledby={id} size="sm"><SelectValue /></SelectTrigger>
      <SelectPopup alignItemWithTrigger={false}>{items.map(item => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectPopup>
    </Select>
  </InspectorRow>
}

/** A label on the left and a control on the right, the control taking the wider share. */
export function InspectorRow({ label, id, children }: { label: string; id: string; children: ReactNode }) {
  return <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] items-center gap-3">
    <span id={id} className="text-sm text-haku-secondary">{label}</span>
    {children}
  </div>
}

export const inspectorLabel = "font-mono text-xs/4 font-normal tracking-wider text-haku-secondary uppercase sm:text-xs/4"

function InspectorSection({ title, children }: { title: string; children: ReactNode }) {
  return <section aria-label={title} className="grid grid-cols-1 gap-1.5">
    <h3 className={inspectorLabel}>{title}</h3>
    {children}
  </section>
}

/** A read-only property row: icon, label and value. */
function Property({ icon, label, value }: { icon: StudioGlyph; label: string; value: ReactNode }) {
  return <div className="flex min-h-8 items-center gap-2.5 text-sm">
    <StudioIcon icon={icon} className="size-4 shrink-0 text-haku-secondary" />
    <span className="text-haku-secondary">{label}</span>
    <span className="ms-auto truncate text-end font-mono text-xs">{value}</span>
  </div>
}

/** The display's look in one line, opening the settings sheet: theme and surface, then the background. */
function DisplaySettingsCard({ entry, keyColor }: { entry: DisplaySettingsEntry; keyColor: string }) {
  const detail = [entry.summary, entry.background !== undefined ? describeBackground(entry.background, "No background") : null].filter(Boolean).join(" · ")
  return <div className="rounded-lg border border-haku-divider bg-haku-raised p-1">
    <Button variant="ghost" className="h-auto min-w-0 justify-start gap-3 px-2.5 py-2 text-start font-normal" onClick={entry.open}>
      <span aria-hidden className="size-4 shrink-0 rounded-full border border-black/10" style={{ backgroundColor: keyColor }} />
      <span className="grid min-w-0 flex-1">
        <span className="truncate">Display settings</span>
        {detail && <span className="truncate text-xs text-haku-secondary" title={detail}>{detail}</span>}
      </span>
      <StudioIcon icon={ArrowRight01Icon} className="ms-auto shrink-0 text-haku-secondary" />
    </Button>
  </div>
}

/** The inspector shown when nothing on the canvas is selected. */
export function DisplayInspector({ name, configuration, orientation, pages, onRevealPage, readOnly = true, reportedScreen, onChangeConfiguration, displaySettings, preview = fallbackPreview }: {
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
  preview?: PreviewStyle
}) {
  const profile: GridProfile | undefined = configuration.profiles[orientation]
  const enabled = (["landscape", "portrait"] as const).filter(item => configuration.profiles[item])
  return <InspectorSections>
    <div>
      <h2 className="wrap-anywhere text-xl font-normal">{name}</h2>
      <p className="mt-1 font-mono text-xs text-haku-secondary">Display · {pages.length} {pages.length === 1 ? "page" : "pages"}</p>
    </div>
    <InspectorSection title="Screen">
      {!(onChangeConfiguration && enabled.length) && <Property icon={DeviceRotateIcon} label="Orientation" value={enabled.length ? enabled.map(item => orientationLabel[item]).join(" · ")
        : <span className="text-haku-tertiary">Not measured yet</span>} />}
      {profile && !onChangeConfiguration && <Property icon={CornersOutIcon} label="Resolution" value={`${profile.widthCssPx} × ${profile.heightCssPx}`} />}
      {profile && <Property icon={GridFourIcon} label="Grid" value={`${profile.cols} × ${profile.rows}`} />}
      {onChangeConfiguration && enabled.length > 0 && <div className="mt-2 grid gap-3">
        <ScreenControls configuration={configuration} orientation={orientation} reportedScreen={reportedScreen} readOnly={readOnly}
          labelClassName="text-sm text-haku-secondary" onChange={onChangeConfiguration} />
        <LayoutsControl configuration={configuration} readOnly={readOnly} labelClassName="text-sm text-haku-secondary" onChange={onChangeConfiguration} />
      </div>}
    </InspectorSection>
    {displaySettings && <InspectorSection title="Appearance">
      <DisplaySettingsCard entry={displaySettings} keyColor={preview.keyColor} />
      <p className="text-xs text-haku-secondary">Saves to the display right away, without publishing.</p>
    </InspectorSection>}
    <InspectorSection title="Pages">
      <PageCards pages={pages} homePageId={configuration.homePageId} onReveal={onRevealPage}
        onReorder={!readOnly && onChangeConfiguration ? order => onChangeConfiguration({ ...configuration, pageOrder: order }) : undefined} />
    </InspectorSection>
  </InspectorSections>
}

/** The inspector shown when a page is selected. */
export function PageInspector({ page, index, profile, orientation, readOnly, catalog, onSelectWidget, onAddWidget, onChangePage, configuration, onChangeConfiguration, preview = fallbackPreview, embedded = false }: {
  /** Only the page's appearance, for the Full Page inspector. */
  embedded?: boolean
  page: EditorPage
  /** For the page's zoom, which moves its placements onto a new grid. */
  configuration?: V1Configuration
  onChangeConfiguration?: (configuration: V1Configuration) => void
  index: number
  profile?: GridProfile
  orientation: Orientation
  readOnly: boolean
  catalog: WidgetCatalog
  onSelectWidget: (widget: DraftWidget) => void
  /** Opens the widget picker for this page; absent when read-only or the display is full. */
  onAddWidget?: () => void
  onChangePage?: (page: EditorPage) => void
  preview?: PreviewStyle
}) {
  function appearance(next: NonNullable<EditorPage["appearance"]>) {
    const kept = Object.fromEntries(Object.entries(next).filter(([, value]) => value !== undefined))
    const { appearance: _, ...rest } = page
    onChangePage?.(Object.keys(kept).length ? { ...rest, appearance: kept } : rest)
  }
  const placed = page.layouts[orientation]?.placements.length ?? 0
  // A Full Page widget may paint its own background or the theme's (doc 35); then the page's wallpaper isn't used.
  const fullPage = page.fullPage && page.widgets.find(widget => widget.id === page.fullPage!.instanceId)
  const fullPageEntry = fullPage ? catalog.get(fullPage.definitionId) : undefined
  const owner = pageBackgroundOf(fullPageEntry)
  function appearanceSection() {
    return <InspectorSection title="Appearance">
      <div className="grid gap-4">
        {owner ? <div className="grid gap-1">
          <Property icon={ImageIcon} label="Background" value={owner === "theme" ? "Theme colour" : "Widget's own"} />
          <p className="text-xs text-haku-secondary">Set by {fullPageEntry?.title ?? "the widget"}, so the page has no wallpaper.</p>
        </div>
          : <BackgroundEditor value={page.background} noneLabel="Display default" preview={preview} readOnly={readOnly}
            onChange={onChangePage && (background => onChangePage({ ...page, background }))} />}
        {onChangePage && <>
          {!page.fullPage && <Override label="Surface" value={page.appearance?.surface} inherited={preview.surface} options={surfaceLabels} readOnly={readOnly}
            onChange={surface => appearance({ ...page.appearance, surface })} />}
          <Override label="Widget colour" value={page.appearance?.rendering} inherited={preview.rendering} options={renderingLabels} readOnly={readOnly}
            onChange={rendering => appearance({ ...page.appearance, rendering })} />
          <p className="text-xs text-haku-secondary">Page choices replace the display's settings on this page once you publish.</p>
        </>}
      </div>
    </InspectorSection>
  }
  if (embedded) return <InspectorSections>
    {configuration && onChangeConfiguration && <PageZoomControl fullPage={Boolean(page.fullPage)} configuration={configuration} pageId={page.id}
      readOnly={readOnly} labelClassName={inspectorLabel} onChange={onChangeConfiguration} />}
    {appearanceSection()}
  </InspectorSections>
  return <InspectorSections>
    <div>
      <h2 className="wrap-anywhere text-xl font-normal">{page.name}</h2>
      {profile && <p className="mt-1 font-mono text-xs text-haku-secondary">
        Page {String(index + 1).padStart(2, "0")} · {page.fullPage ? "Full Page" : <>Grid {profile.cols}×{profile.rows}{!placed && " · empty"}</>}
      </p>}
    </div>
    <div className="grid gap-5">
      <Property icon={GridFourIcon} label="Layout" value={page.fullPage ? "Full Page" : "Grid"} />
      {configuration && onChangeConfiguration && <PageZoomControl fullPage={Boolean(page.fullPage)} configuration={configuration} pageId={page.id} readOnly={readOnly}
        labelClassName={inspectorLabel} onChange={onChangeConfiguration} />}
    </div>
    {appearanceSection()}
    {(page.widgets.length > 0 || onAddWidget) && <InspectorSection title="Widgets">
      <ul aria-label="Widgets" className={inspectorList}>{page.widgets.map(widget => <li key={widget.id}>
        <InspectorCard icon={isLight(catalog.get(widget.definitionId)) ? LightbulbIcon : SquaresFourIcon} label={widgetName(widget, catalog.get(widget.definitionId)?.title)}
          trailing={findPlacement(page, orientation, widget.id) ? undefined : <span className="text-xs text-haku-secondary">Unplaced</span>}
          onClick={() => onSelectWidget(widget)} />
      </li>)}
        {onAddWidget && <li><InspectorCard icon={Add01Icon} label="Add widget" onClick={onAddWidget} /></li>}
      </ul>
    </InspectorSection>}
  </InspectorSections>
}
