import { useRef, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { Link, useBeforeUnload, useBlocker, useParams } from "react-router"
import { ArrowLeft02Icon, ReloadIcon } from "@hugeicons/core-free-icons"
import { RequestError } from "@haku/browser"
import { studioApi, type Draft } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { keys, useDisplay, useDisplayConfiguration, useServerReady } from "@/api/queries"
import { StudioIcon } from "@/components/haku/icon"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogDescription, DialogFooter, DialogHeader, DialogPopup, DialogTitle } from "@/components/ui/dialog"
import { Spinner } from "@/components/ui/spinner"
import { StatusBadge } from "@/shell/status-badge"
import { useMediaQuery } from "@/shell/use-media-query"
import { useStore } from "zustand"
import { createEditorStore } from "./store"
import type { EditorDraft } from "./model"
import { EditorWorkspace } from "./workspace"

export default function LiveEditor() {
  const { displayId = "" } = useParams()
  return <EditorLoader key={displayId} displayId={displayId} />
}

function EditorLoader({ displayId }: { displayId: string }) {
  const display = useDisplay(displayId)
  const draft = useQuery({
    queryKey: keys.draft(displayId),
    queryFn: ({ signal }) => studioApi.draft(displayId, signal),
    enabled: display.isSuccess,
  })
  const definitions = useQuery({
    queryKey: ["editor", "widgets"], queryFn: ({ signal }) => studioApi.widgets(signal), enabled: display.isSuccess,
  })
  const light = definitions.data?.find(widget => widget.key === "haku.light")
  const manifest = useQuery({
    queryKey: ["editor", "widgets", light?.id, light?.activeVersionId],
    queryFn: ({ signal }) => studioApi.widgetVersion(light!.id, light!.activeVersionId, signal),
    enabled: Boolean(light),
  })
  const spaceId = display.data?.spaceId
  const resources = useQuery({
    queryKey: ["spaces", spaceId, "resources"],
    queryFn: ({ signal }) => studioApi.spaceResources(spaceId!, signal),
    enabled: Boolean(spaceId),
  })
  const current = useDisplayConfiguration(display.data)
  const ready = useServerReady()
  const error = display.error ?? draft.error ?? definitions.error ?? manifest.error ?? resources.error

  if (!display.data || !draft.data || !definitions.data || (light && !manifest.data) || !resources.data) {
    return <main className="grid content-start justify-items-start gap-4 p-6">
      <Button variant="outline" render={<Link to="/displays" />}>Back to Displays<StudioIcon icon={ArrowLeft02Icon} /></Button>
      {error ? <>
        <Alert variant="error">{problemMessage(error)}</Alert>
        <Button variant="outline" onClick={() => {
          if (display.isError) void display.refetch()
          if (draft.isError) void draft.refetch()
          if (definitions.isError) void definitions.refetch()
          if (manifest.isError) void manifest.refetch()
          if (resources.isError) void resources.refetch()
        }}><StudioIcon icon={ReloadIcon} />Try again</Button>
      </> : <p role="status" className="flex items-center gap-2"><Spinner />Loading editor…</p>}
    </main>
  }

  return <LiveDraft name={display.data.name} displayId={displayId} initial={draft.data} resources={resources.data}
    lightId={light?.id} footprints={manifest.data?.package.footprints ?? []}
    published={current.data?.source === "published" ? current.data.configuration : undefined}
    ready={ready.data} />
}

function fromServer(draft: Draft): EditorDraft {
  return { configuration: draft.configuration, parking: draft.parking ?? [] }
}

function LiveDraft({ name, displayId, initial, resources, lightId, footprints, published, ready }: {
  name: string; displayId: string; initial: Draft; resources: Awaited<ReturnType<typeof studioApi.spaceResources>>
  lightId?: string; footprints: { cols: number; rows: number }[]
  published?: Draft["configuration"]; ready?: boolean
}) {
  const queryClient = useQueryClient()
  const wide = useMediaQuery("(min-width: 1024px)")
  const [store] = useState(() => createEditorStore(fromServer(initial)))
  const draft = useStore(store, state => state.draft)
  const [saved, setSaved] = useState(() => ({ document: draft, version: initial.version, revision: initial.activeRevisionId }))
  const [view, setView] = useState<"draft" | "published">("draft")
  const [status, setStatus] = useState("")
  const [error, setError] = useState<unknown>(null)
  const [conflict, setConflict] = useState(false)
  const [saving, setSaving] = useState(false)
  const [reloadOpen, setReloadOpen] = useState(false)
  const saveLock = useRef(false)
  const dirty = draft !== saved.document
  const unsupported = !lightId || draft.configuration.pages.some(page => page.widgets.some(widget => widget.definitionId !== lightId))
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && (
    currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search
  ) && !nextLocation.pathname.endsWith("/sign-in"))

  useBeforeUnload(event => {
    if (!dirty) return
    event.preventDefault()
    event.returnValue = true
  })

  async function save() {
    if (saveLock.current || conflict || unsupported) return false
    const document = store.getState().draft
    if (document === saved.document) return true
    saveLock.current = true
    setSaving(true)
    setError(null)
    try {
      const next = await studioApi.saveDraft(displayId, saved.version, document.configuration, document.parking)
      setSaved({ document, version: next.version, revision: next.activeRevisionId })
      setStatus("Draft saved.")
      queryClient.setQueryData(keys.draft(displayId), next)
      void queryClient.invalidateQueries({ queryKey: keys.configuration(displayId, null), exact: true })
      return true
    } catch (cause) {
      setError(cause)
      setConflict(cause instanceof RequestError && cause.problem?.code === "DRAFT_CHANGED")
      return false
    } finally {
      saveLock.current = false
      setSaving(false)
    }
  }

  async function reload() {
    if (saveLock.current) return
    saveLock.current = true
    setSaving(true)
    try {
      const next = await studioApi.draft(displayId)
      const document = fromServer(next)
      store.getState().reset(document)
      setSaved({ document, version: next.version, revision: next.activeRevisionId })
      queryClient.setQueryData(keys.draft(displayId), next)
      void queryClient.invalidateQueries({ queryKey: keys.display(displayId), exact: true })
      setConflict(false)
      setError(null)
      setReloadOpen(false)
      setStatus("Draft reloaded.")
    } catch (cause) {
      setError(cause)
    } finally {
      saveLock.current = false
      setSaving(false)
    }
  }

  const publishedView = view === "published" ? published : undefined
  const readOnly = unsupported || Boolean(publishedView)
  return <>
    <EditorWorkspace name={name} initial={saved.document} store={store} lightId={lightId} resources={resources} footprints={footprints}
      readOnly={readOnly} viewConfiguration={publishedView} header={
        <StatusBadge tone={ready ? "positive" : "neutral"}>{ready === undefined ? "Checking server" : ready ? "Server online" : "Server offline"}</StatusBadge>
      }
      controls={<>
        <span role="status" className="text-xs text-haku-secondary">{dirty ? "Unsaved changes" : status}</span>
        {published && <div role="group" aria-label="Editor version" className="flex gap-1">
          <Button variant={view === "published" ? "secondary" : "ghost"} size="sm" aria-pressed={view === "published"}
            onClick={() => setView("published")}>Published</Button>
          <Button variant={view === "draft" ? "secondary" : "ghost"} size="sm" aria-pressed={view === "draft"}
            onClick={() => setView("draft")}>Draft</Button>
        </div>}
        <Button variant="ghost" size="sm" render={<Link to={`/displays/${displayId}?tab=pages`} />}>Back to Pages<StudioIcon icon={ArrowLeft02Icon} /></Button>
        {wide && !readOnly && <Button variant="outline" size="sm" disabled={!dirty || conflict || saving}
          onClick={() => void save()}>{saving ? "Saving…" : "Save draft"}</Button>}
      </>}
      notices={<>
        {unsupported && <Alert>This display contains widgets that the Light editor cannot edit.</Alert>}
        {conflict ? <Alert variant="warning">
          A newer draft is available. Your changes are still here.
          <Button variant="outline" size="sm" onClick={() => setReloadOpen(true)}>Reload draft</Button>
        </Alert> : error !== null && <Alert variant="error">{problemMessage(error)}</Alert>}
      </>} />
    <Dialog open={blocker.state === "blocked"} onOpenChange={open => { if (!open && blocker.state === "blocked") blocker.reset() }}>
      <DialogPopup showCloseButton={false}>
        <DialogHeader><DialogTitle>Leave the editor?</DialogTitle><DialogDescription>Save your draft or discard your unsaved changes.</DialogDescription></DialogHeader>
        {error !== null && <div className="px-6"><Alert variant="error">{conflict ? "A newer draft is available. Go back to review the conflict." : problemMessage(error)}</Alert></div>}
        <DialogFooter>
          <DialogClose render={<Button variant="ghost" />}>Keep editing</DialogClose>
          <Button variant="destructive-outline" disabled={saving} onClick={() => blocker.proceed?.()}>Discard changes</Button>
          <Button variant="jade" disabled={saving || unsupported || conflict} onClick={() => {
            void save().then(ok => { if (ok) blocker.proceed?.() })
          }}>Save and leave</Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
    <Dialog open={reloadOpen} onOpenChange={setReloadOpen}>
      <DialogPopup showCloseButton={false}>
        <DialogHeader><DialogTitle>Reload the draft?</DialogTitle><DialogDescription>Reloading discards your unsaved changes.</DialogDescription></DialogHeader>
        {error !== null && !conflict && <div className="px-6"><Alert variant="error">{problemMessage(error)}</Alert></div>}
        <DialogFooter><DialogClose render={<Button variant="ghost" />}>Cancel</DialogClose>
          <Button variant="destructive-outline" disabled={saving} onClick={() => void reload()}>Reload and discard</Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  </>
}
