import { useEffect, useRef, useState, type CSSProperties, type TouchEvent } from "react"
import type { GridProfile, Orientation } from "@haku/contracts"
import { DisplayGrid, DisplaySurface, LightWidget } from "@haku/renderer-react"
import { Copy01Icon, InformationCircleIcon } from "@hugeicons/core-free-icons"
import { copyFieldValue } from "@/components/haku/copy-field"
import { StudioIcon } from "@/components/haku/icon"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs"
import type { EditorPage, Point } from "./model"
import { lightPreviewState, widgetName, type BindableLight } from "./widget-inspector"

export function PhonePreview({ pages, selectedId, onSelect, orientation, profile, lightId, resources, published, editorLink }: {
  pages: EditorPage[]; selectedId?: string; onSelect: (id: string) => void; orientation: Orientation; profile?: GridProfile
  lightId?: string; resources: readonly BindableLight[]; published: boolean; editorLink?: string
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

  return <section className="mx-auto grid w-full max-w-xl content-start gap-4 p-4">
    <div>
      <h2 className="text-xl font-semibold">Pages</h2>
      <p className="mt-1 text-sm text-haku-secondary">{published ? "Published preview" : "Draft preview"}</p>
    </div>
    {page && profile && <Tabs value={page.id} onValueChange={onSelect}>
      <div ref={strip} className="-mx-1 overflow-x-auto px-1 pb-2">
        <TabsList aria-label="Display pages" className="max-w-none justify-start" loopFocus={false} activateOnFocus>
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
              <DisplaySurface><DisplayGrid page={item} profile={profile} layout={item.layouts[orientation]}
                renderWidget={(widget, rows) => lightId && lightId !== widget.definitionId
                  ? <div className="editor-unsupported">{widgetName(widget)}</div>
                  : <LightWidget widget={widget} rows={rows} state={lightPreviewState(widget, resources.find(resource => resource.id === widget.bindings.light))} />} /></DisplaySurface>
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
