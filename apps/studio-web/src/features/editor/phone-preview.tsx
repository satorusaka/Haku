import { useEffect, useRef, useState, type CSSProperties, type TouchEvent } from "react"
import { pageProfile, type GridProfile, type Orientation } from "@haku/contracts"
import { DisplaySurface } from "@haku/renderer-react"
import { Copy01Icon, InformationCircleIcon } from "@hugeicons/core-free-icons"
import { copyFieldValue } from "@/components/haku/copy-field"
import { StudioIcon } from "@/components/haku/icon"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs"
import type { EditorPage, Point } from "./model"
import type { BindableLight } from "./widget-inspector"
import { fullPageWidgetOf, PageGrid, WidgetPreview, type WidgetCatalog } from "./catalog"

export function PhonePreview({ pages, selectedId, onSelect, orientation, profile, catalog, resources, editorLink }: {
  pages: EditorPage[]; selectedId?: string; onSelect: (id: string) => void; orientation: Orientation; profile?: GridProfile
  catalog: WidgetCatalog; resources: readonly BindableLight[]; editorLink?: string
}) {
  const page = pages.find(item => item.id === selectedId) ?? pages[0]
  const start = useRef<Point | null>(null)
  const activeTab = useRef<HTMLButtonElement>(null)
  const strip = useRef<HTMLDivElement>(null)
  const linkInput = useRef<HTMLInputElement>(null)
  const [copyStatus, setCopyStatus] = useState<"copied" | "manual">()

  useEffect(() => {
    if (!activeTab.current || !strip.current) return
    const tab = activeTab.current.getBoundingClientRect()
    const viewport = strip.current.getBoundingClientRect()
    if (tab.left < viewport.left) strip.current.scrollLeft += tab.left - viewport.left
    else if (tab.right > viewport.right) strip.current.scrollLeft += tab.right - viewport.right
  }, [page?.id])

  useEffect(() => {
    if (copyStatus !== "manual") return
    linkInput.current?.focus()
    linkInput.current?.select()
  }, [copyStatus])

  function finishSwipe(event: TouchEvent<HTMLDivElement>, current: number) {
    const origin = start.current
    start.current = null
    const touch = event.changedTouches[0]
    if (!origin || !touch || event.touches.length) return
    const horizontal = touch.clientX - origin.x
    if (Math.abs(horizontal) < 48 || Math.abs(horizontal) <= Math.abs(touch.clientY - origin.y) * 1.25) return
    const next = pages[current + (horizontal < 0 ? 1 : -1)]
    if (next) onSelect(next.id)
  }

  return <section aria-label="Page preview" className="grid content-start gap-4">
    {page && profile && <Tabs value={page.id} onValueChange={onSelect}>
      <div ref={strip} className="-mx-4 mb-4 overflow-x-auto border-b border-haku-divider-subtle px-4">
        <TabsList variant="underline" aria-label="Display pages" className="max-w-none justify-start" loopFocus={false} activateOnFocus>
          {pages.map((item, index) => <TabsTab key={item.id} value={item.id} ref={item.id === page.id ? activeTab : undefined}
            className="max-w-52 gap-2">
            <span aria-hidden className="font-mono text-xs text-haku-secondary">{String(index + 1).padStart(2, "0")}</span>
            <span className="truncate">{item.name}</span>
          </TabsTab>)}
        </TabsList>
      </div>
      {pages.map((item, index) => <TabsPanel key={item.id} value={item.id} className="min-w-0 data-ending-style:hidden">
        <div className="rounded-xl border border-haku-divider-subtle bg-shell p-2">
          <div className="editor-small-preview touch-pan-y rounded-md" style={{ aspectRatio: `${profile.widthCssPx} / ${profile.heightCssPx}` }}
            onTouchStart={event => {
              const touch = event.touches[0]
              start.current = event.touches.length === 1 && touch ? { x: touch.clientX, y: touch.clientY } : null
            }}
            onTouchCancel={() => { start.current = null }}
            onTouchEnd={event => finishSwipe(event, index)}>
            <div style={{ "--editor-width": profile.widthCssPx, "--editor-height": profile.heightCssPx } as CSSProperties}>
              <DisplaySurface><PageGrid page={item} fullPage={fullPageWidgetOf(item, catalog)} resources={resources} profile={pageProfile({ profiles: { [orientation]: profile } }, item, orientation) ?? profile} layout={item.layouts[orientation]}
                renderWidget={(widget, rows) => {
                  const grid = pageProfile({ profiles: { [orientation]: profile } }, item, orientation) ?? profile
                  const entry = catalog.get(widget.definitionId)
                  const cols = item.layouts[orientation]?.placements.find(placement => placement.instanceId === widget.id)?.cols
                  return <WidgetPreview widget={widget} entry={entry} rows={rows} cols={cols} resources={resources} profile={grid} />
                }} /></DisplaySurface>
            </div>
          </div>
        </div>
      </TabsPanel>)}
    </Tabs>}
    {page && profile && <p className="text-center text-xs text-haku-secondary">
      {pages.length > 1 ? "Read-only preview · swipe to change pages" : "Read-only preview"}
    </p>}
    <Alert variant="info" role="note">
      <StudioIcon icon={InformationCircleIcon} />
      <AlertTitle>Editing needs a larger screen.</AlertTitle>
      <AlertDescription>Use a tablet or computer to place widgets.</AlertDescription>
    </Alert>
    {editorLink && <>
      <Button variant="outline" onClick={async () => {
        setCopyStatus(await copyFieldValue(editorLink, linkInput) ? "copied" : "manual")
      }}><StudioIcon icon={Copy01Icon} />Copy editor link</Button>
      {copyStatus === "manual" && <Input ref={linkInput} aria-label="Editor link" value={editorLink} readOnly
        onFocus={event => event.currentTarget.select()} />}
      {copyStatus && <p role="status" className="text-sm text-haku-secondary">
        {copyStatus === "copied" ? "Editor link copied." : "Select and copy the editor link."}
      </p>}
    </>}
  </section>
}
