import { useMutation, useQueryClient } from "@tanstack/react-query"
import {
  ArrowUpRightIcon,
  QrCodeIcon,
  LinkBreakIcon,
  PencilSimpleIcon,
  TelevisionSimpleIcon as DisplayIcon,
  ArrowLeftIcon,
  ArrowsClockwiseIcon,
  GearSixIcon,
} from "@phosphor-icons/react"
import { StudioIcon } from "@/components/haku/icon"
import { DisplaySettingsSheet } from "./display-settings-sheet"
import { useEffect, useRef, useState } from "react"
import { Link, useParams, useSearchParams } from "react-router"
import { launchUrl, studioApi } from "@/api/client"
import { isNotFound, problemMessage } from "@/api/errors"
import { keys, useDisplay, useDisplayConfiguration, useFleet, usePairings } from "@/api/queries"
import { CopyField, copyFieldValue } from "@/components/haku/copy-field"
import { DetailRow, DetailSection } from "@/components/haku/detail-section"
import { EmptyState } from "@/components/haku/empty-state"
import { Alert } from "@/components/ui/alert"
import {
  AlertDialog, AlertDialogClose, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader,
  AlertDialogPopup, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs"
import { LiveShell } from "@/features/live-shell"
import { describeConfiguration, lastSeenLabel } from "@/lib/display-profile"
import { useIsOwner } from "@/session/session"
import { useMediaQuery } from "@/shell/use-media-query"
import { PairDialog } from "./pair-dialog"
import { DisplayActions } from "./display-actions"
import { DisplayPages, useDisplayPages } from "./display-pages"
import { PublicationHistory } from "./display-publications"

export function LiveDisplayOverview() {
  const { displayId = "" } = useParams()
  return <DisplayOverview key={displayId} displayId={displayId} />
}

function DisplayOverview({ displayId }: { displayId: string }) {
  const isOwner = useIsOwner()
  const [settingsOpen, setSettingsOpen] = useState(false)
  const compact = useMediaQuery("(width < 640px)")
  const desktop = useMediaQuery("(min-width: 1024px)")
  const display = useDisplay(displayId)
  const config = useDisplayConfiguration(display.data)
  const fleet = useFleet()
  const pairings = usePairings(displayId, isOwner && display.isSuccess)
  const queryClient = useQueryClient()
  const [params, setParams] = useSearchParams()
  const requested = params.get("tab")
  const tab = requested === "pages" || requested === "history" ? requested : "overview"
  const pages = useDisplayPages(display.data, config, tab === "pages")
  const pageCount = pages.selected.data?.configuration.pages.length
  const [open, setOpen] = useState(false)
  const [overlay, setOverlay] = useState<{ replacement: boolean } | null>(null)
  const [copyFeedback, setCopyFeedback] = useState("")
  const [revokeTarget, setRevokeTarget] = useState<string | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const pairButton = useRef<HTMLButtonElement>(null)
  const revokeButton = useRef<HTMLButtonElement>(null)
  const cancelRevokeButton = useRef<HTMLButtonElement>(null)
  const revoking = useRef(false)
  const revocationComplete = useRef(false)
  const launchInput = useRef<HTMLInputElement>(null)
  const ready = display.isSuccess
  const revoke = useMutation({
    mutationFn: (pairingId: string) => studioApi.revokePairing(displayId, pairingId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: keys.pairings(displayId), exact: true })
      revocationComplete.current = true
      setRevokeTarget(null)
    },
    onSettled: () => { revoking.current = false },
  })

  useEffect(() => { if (ready) heading.current?.focus() }, [ready])

  if (!display.data) {
    return <LiveShell title="Display" detail>
      {display.isPending ? <p role="status" className="flex items-center gap-2 px-4 py-6"><Spinner />Loading display…</p> :
        <EmptyState icon={<StudioIcon icon={DisplayIcon} />} title={isNotFound(display.error) ? "Display unavailable" : "Couldn’t load this display"}
          description={problemMessage(display.error)}
          action={isNotFound(display.error) ? <Button variant="outline" render={<Link to="/displays" />}>Back to Displays<StudioIcon icon={ArrowLeftIcon} /></Button> :
            <Button variant="outline" onClick={() => void display.refetch()}><StudioIcon icon={ArrowsClockwiseIcon} />Try again</Button>} />}
    </LiveShell>
  }

  const current = display.data
  const facts = config.data ? describeConfiguration(config.data.configuration) : null
  const space = fleet.spaces.find(item => item.id === current.spaceId)?.name
  const summary = [facts?.orientationLabel, facts?.size, facts?.grid, space].filter(Boolean).join(" · ")
  const paired = pairings.data?.find(pairing => pairing.revokedAt === null)
  const url = launchUrl(current.id)
  const pairActions = <div className="flex w-full flex-wrap gap-2">
    <Button ref={pairButton} variant={paired ? "outline" : "jade"}
      onClick={() => { setOverlay({ replacement: Boolean(paired) }); setOpen(true) }}>
      <StudioIcon icon={QrCodeIcon} aria-hidden />{paired ? "Pair replacement" : "Pair display"}
    </Button>
    {paired && <AlertDialogTrigger render={<Button ref={revokeButton} variant="destructive-outline" />}>
      <StudioIcon icon={LinkBreakIcon} />Revoke pairing
    </AlertDialogTrigger>}
  </div>

  function changeRevokeOpen(next: boolean) {
    if (revoking.current) return
    if (next && paired) {
      revoke.reset()
      revocationComplete.current = false
      setRevokeTarget(paired.id)
    } else {
      setRevokeTarget(null)
    }
  }

  function confirmRevoke() {
    if (revokeTarget === null || revoking.current) return
    revoking.current = true
    revoke.mutate(revokeTarget)
  }

  async function copyLaunch() {
    setCopyFeedback(await copyFieldValue(url, launchInput)
      ? "Launch URL copied."
      : "Launch URL selected. Press ⌘C or Ctrl+C to copy it.")
  }

  return (
    <LiveShell title={current.name} detail>
      <div className="px-4 pt-4 pb-10 sm:px-6 lg:px-10 lg:pt-7">
        {!desktop && <nav aria-label="Breadcrumb" className="mb-2 text-xs text-haku-secondary">
          <Link to="/displays" className="hover:underline">Displays</Link><span aria-hidden className="ms-2">/</span>
        </nav>}
        <header className="mb-6 sm:flex sm:items-center sm:justify-between sm:gap-4">
          <div className="min-w-0">
            <h1 tabIndex={-1} ref={heading} className="wrap-anywhere text-2xl leading-8 font-normal outline-none">{current.name}</h1>
            {summary && <p className="mt-1 text-sm text-haku-secondary sm:mt-2">{summary}</p>}
          </div>
          <div className="mt-3 flex shrink-0 flex-wrap gap-2 sm:mt-0">
            <Button variant="outline" render={<a href={url} target="_blank" rel="noreferrer" />}>
              Open display<StudioIcon icon={ArrowUpRightIcon} />
            </Button>
            <Button variant="outline" onClick={() => setSettingsOpen(true)}><StudioIcon icon={GearSixIcon} />Display settings</Button>
            <Button variant="jade" render={<Link to={`/displays/${current.id}/editor`} />}>
              <StudioIcon icon={PencilSimpleIcon} />Open editor
            </Button>
            {isOwner && <DisplayActions display={current} />}
          </div>
          <DisplaySettingsSheet displayId={current.id} displayName={current.name} open={settingsOpen} onOpenChange={setSettingsOpen} />
        </header>
        <Tabs value={tab} onValueChange={value => setParams(value === "overview" ? {} : { tab: value }, { replace: true })}>
          <div className="border-b border-haku-divider-subtle">
            <TabsList variant="underline" aria-label="Display details">
              <TabsTab value="overview">Overview</TabsTab>
              <TabsTab value="pages">Pages{pageCount !== undefined && ` · ${pageCount}`}</TabsTab>
              <TabsTab value="history">Publication history</TabsTab>
            </TabsList>
          </div>
          <TabsPanel value="overview">
            <div className="mt-3 grid items-start gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,4fr)]">
              <DetailSection title="Status" compact={compact}>
                <dl>
                  <DetailRow label="Space">{space ?? "—"}</DetailRow>
                  <DetailRow label="Published" meta={config.data?.publishedAt ? lastSeenLabel(config.data.publishedAt) : undefined}>
                    {current.activeRevisionId ? "Published" : "Not published"}
                  </DetailRow>
                  <DetailRow label="Last seen">{lastSeenLabel(current.lastSeenAt)}</DetailRow>
                  <DetailRow label="Profile" mono={Boolean(facts)}>{facts?.profileLine ?? (config.isError ? "Profile unavailable" : "Loading…")}</DetailRow>
                  <DetailRow label="Pages">{facts?.pagesLine ?? (config.isError ? "Pages unavailable" : "Loading…")}</DetailRow>
                </dl>
                {config.isError && <div className="grid gap-2 px-4 py-3">
                  <Alert variant="error">{problemMessage(config.error)}</Alert>
                  <Button variant="outline" className="justify-self-start" onClick={() => void config.refetch()}><StudioIcon icon={ArrowsClockwiseIcon} />Try again</Button>
                </div>}
              </DetailSection>
              {isOwner && <AlertDialog open={revokeTarget !== null} onOpenChange={changeRevokeOpen}>
                <DetailSection title="Pairing" compact={compact} footer={pairings.isSuccess ? pairActions : undefined}>
                  {pairings.isError ? <div className="grid gap-2 px-4 py-3">
                    <Alert variant="error">{problemMessage(pairings.error)}</Alert>
                    <Button variant="outline" className="justify-self-start" onClick={() => void pairings.refetch()}><StudioIcon icon={ArrowsClockwiseIcon} />Try again</Button>
                  </div> : <dl>
                    <DetailRow label="Status">
                      <span role="status">{pairings.isPending ? "Checking…" : paired ? "Paired" : "Unpaired"}</span>
                    </DetailRow>
                    {paired && <DetailRow label="Paired since">{lastSeenLabel(paired.createdAt)}</DetailRow>}
                    <div className="grid gap-2 px-4 py-3">
                      <dt className="text-xs text-haku-secondary">Launch URL</dt>
                      <dd><CopyField label="Launch URL" value={url} input={launchInput} onCopy={() => void copyLaunch()} /></dd>
                      <dd role="status" className={copyFeedback ? "text-xs text-haku-secondary" : "sr-only"}>{copyFeedback}</dd>
                    </div>
                  </dl>}
                </DetailSection>
                <AlertDialogPopup initialFocus={cancelRevokeButton}
                  finalFocus={() => (revocationComplete.current ? pairButton.current : revokeButton.current) ?? heading.current}>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Revoke this browser pairing?</AlertDialogTitle>
                    <AlertDialogDescription className="wrap-anywhere">
                      The browser for {current.name} loses access and returns to pairing when it next reaches Haku.
                      The display and its publication stay ready for a new pairing.
                    </AlertDialogDescription>
                    {revoke.isError && <Alert variant="error">{problemMessage(revoke.error, "revoke-pairing")}</Alert>}
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogClose render={<Button ref={cancelRevokeButton} variant="ghost" disabled={revoke.isPending} />}>Cancel</AlertDialogClose>
                    <Button variant="destructive-outline" loading={revoke.isPending} onClick={confirmRevoke}>Revoke browser</Button>
                  </AlertDialogFooter>
                </AlertDialogPopup>
              </AlertDialog>}
            </div>
          </TabsPanel>
          <TabsPanel value="pages"><DisplayPages pages={pages} /></TabsPanel>
          <TabsPanel value="history"><PublicationHistory display={current} /></TabsPanel>
        </Tabs>
      </div>
      {overlay && <PairDialog display={current} replacement={overlay.replacement} open={open} onOpenChange={setOpen}
        onDismissed={() => setOverlay(null)} finalFocus={() => pairButton.current} />}
    </LiveShell>
  )
}
