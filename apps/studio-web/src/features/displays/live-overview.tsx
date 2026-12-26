import { useEffect, useRef, useState, type ReactNode } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Link, useParams } from "react-router"
import {
  ArrowLeft02Icon, ArrowRight02Icon, CloudUploadIcon, Edit02Icon, HistoryIcon, Home01Icon, LinkOffIcon, ReloadIcon, Settings02Icon,
  Tv02Icon as DisplayIcon, WifiDisconnected01Icon,
} from "@hugeicons/core-free-icons"
import {
  displayRequestCodeLength, normalizeDisplayRequestCode, type V1RuntimeSnapshot,
} from "@haku/contracts"
import { kioskUrl, studioApi, type Configuration, type Display, type DisplayScreen } from "@/api/client"
import { isNotFound, problemMessage } from "@/api/errors"
import { useAuthState, useDisplayLive, keys, useDisplay, useDisplayConfiguration, useDisplayScreen, useDisplaySettings, useFleet, useHouseholdFormats, studioHourCycle } from "@/api/queries"
import { useWatchSpaceValues } from "@/api/studio-stream"
import { CopyField, copyFieldValue } from "@/components/haku/copy-field"
import { DisplayBezel } from "@/components/haku/display-bezel"
import { EmptyState } from "@/components/haku/empty-state"
import { HttpsGuide } from "@/components/haku/https-guide"
import { StudioIcon } from "@/components/haku/icon"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import {
  AlertDialog, AlertDialogClose, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader,
  AlertDialogPopup, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { OTPField, OTPFieldInput, OTPFieldSeparator } from "@/components/ui/otp-field"
import { Spinner } from "@/components/ui/spinner"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { useMediaQuery } from "@/shell/use-media-query"
import { publicationChanges } from "@/features/editor/publish-review"
import { ActivityRows, DisplaySkeleton, PageStripSkeleton, pageWidth, ScreenRows } from "@/features/skeletons/displays"
import { Loading, TextSkeleton } from "@/components/haku/loading"
import { PageName } from "@/features/studio-shell"
import { actionLabels } from "@/features/operations/activity"
import { describeConfiguration, isOnline } from "@/lib/display-profile"
import { cn } from "@/lib/utils"
import { StatusBadge } from "@/shell/status-badge"
import { useIsOwner } from "@/session/session"
import { AddDisplayDialog } from "./add-display-dialog"
import { DisplayActions } from "./display-actions"
import { DisplaySection, factLabel } from "./display-section"
import { PublicationHistory } from "./display-publications"
import { appearanceSummary } from "./display-settings"
import { DisplaySettingsSheet } from "./display-settings-sheet"
import { orderedPages, rotationPages } from "./page-order"
import { PageMiniature } from "./page-miniature"
import { ago, clientLabel, duration, screenSize } from "./screen-labels"

type ScreenState = "online" | "offline" | "none"

export function LiveDisplayOverview() {
  const { displayId = "" } = useParams()
  return <DisplayOverview key={displayId} displayId={displayId} />
}

function useClock() {
  const hourCycle = studioHourCycle(useHouseholdFormats())
  const time = (at: string) => new Date(at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", hourCycle })
  const day = (at: string) => {
    const date = new Date(at)
    const today = new Date()
    if (date.toDateString() === today.toDateString()) return time(at)
    return `${date.toLocaleDateString(undefined, { day: "numeric", month: "short" })}, ${time(at)}`
  }
  return { time, day }
}

function DisplayOverview({ displayId }: { displayId: string }) {
  const isOwner = useIsOwner()
  const [settingsOpen, setSettingsOpen] = useState(false)
  const display = useDisplay(displayId)
  const config = useDisplayConfiguration(display.data)
  const fleet = useFleet()
  const screen = useDisplayScreen(displayId, isOwner && display.isSuccess)
  const live = useDisplayLive(display.data, isOwner)
  useWatchSpaceValues([isOwner && display.data?.activeRevisionId ? display.data.spaceId : undefined])
  const [pairing, setPairing] = useState<{ code: string } | null>(null)
  const [pairingOpen, setPairingOpen] = useState(false)
  const heading = useRef<HTMLHeadingElement>(null)
  const ready = display.isSuccess
  useEffect(() => { if (ready) heading.current?.focus() }, [ready])

  if (!display.data) {
    return <>
      {display.isPending ? <DisplaySkeleton /> :
        <EmptyState icon={<StudioIcon icon={DisplayIcon} />} title={isNotFound(display.error) ? "Display unavailable" : "Couldn’t load this display"}
          description={problemMessage(display.error)}
          action={isNotFound(display.error) ? <Button variant="outline" render={<Link to="/displays" />}>Back to Displays<StudioIcon icon={ArrowLeft02Icon} /></Button> :
            <Button variant="outline" onClick={() => void display.refetch()}><StudioIcon icon={ReloadIcon} />Try again</Button>} />}
    </>
  }

  const current = display.data
  const facts = config.data ? describeConfiguration(config.data.configuration) : null
  const space = fleet.spaces.find(item => item.id === current.spaceId)?.name
  const summary = [space, facts?.size && `${facts.size} ${config.data!.configuration.defaultOrientation}`, facts?.grid && `${facts.grid} grid`,
    facts && `${config.data!.configuration.pages.length} ${config.data!.configuration.pages.length === 1 ? "page" : "pages"}`].filter(Boolean).join(" · ")
  // Owners see the screen itself; Editors only know when the display last reported.
  const state: ScreenState | undefined = isOwner
    ? screen.isSuccess ? screen.data === null ? "none" : screen.data.online ? "online" : "offline" : undefined
    : current.lastSeenAt ? isOnline(current) ? "online" : "offline" : "none"
  const pair = (code = "") => { setPairing({ code }); setPairingOpen(true) }

  return (
    <>
      <PageName title={current.name} />
      <div className="px-4 pt-4 pb-10 sm:px-6 lg:px-10 lg:pt-7">
        <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
          <div className="grid min-w-0 gap-2">
            <div className="flex flex-wrap items-center gap-3">
              <h1 tabIndex={-1} ref={heading} className="wrap-anywhere text-2xl leading-8 font-normal outline-none">{current.name}</h1>
              {state && <ScreenStatus state={state} lastSeen={screen.data?.lastSeenAt ?? current.lastSeenAt} />}
            </div>
            {summary ? <p className="m-0 text-sm text-haku-secondary">{summary}</p> : (fleet.pending || config.isPending) && <TextSkeleton line="text-sm" className="w-64" />}
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <Button variant="outline" onClick={() => setSettingsOpen(true)}><StudioIcon icon={Settings02Icon} />Settings</Button>
            <Button variant="jade" render={<Link to={`/displays/${current.id}/editor`} />}><StudioIcon icon={Edit02Icon} />Open editor</Button>
            {isOwner && <DisplayActions display={current} spaces={fleet.spaces} />}
          </div>
          <DisplaySettingsSheet displayId={current.id} displayName={current.name} open={settingsOpen} onOpenChange={setSettingsOpen} />
        </header>
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="grid min-w-0 gap-5">
            <NowShowing display={current} state={state} screen={screen.data ?? null} snapshot={live.data?.snapshot ?? null}
              loading={live.isPending && live.fetchStatus !== "idle"} owner={isOwner} />
            <Publication display={current} configuration={config.data?.source === "published" ? config.data.configuration : undefined}
              publishedAt={config.data?.publishedAt ?? null} screen={screen.data ?? null} checking={isOwner && screen.isPending} />
          </div>
          {isOwner && <div className="grid min-w-0 gap-5">
            <ScreenCard display={current} screen={screen} onPair={pair} />
            <Activity displayId={current.id} />
          </div>}
        </div>
      </div>
      {pairing && <AddDisplayDialog key={pairing.code} display={current} initialCode={pairing.code} spaces={fleet.spaces} displays={fleet.displays}
        open={pairingOpen} onOpenChange={setPairingOpen} onDismissed={() => setPairing(null)} />}
    </>
  )
}

function ScreenStatus({ state, lastSeen }: { state: ScreenState; lastSeen: string | null }) {
  const { time } = useClock()
  if (state === "none") return <StatusBadge role="status" size="lg">No screen yet</StatusBadge>
  if (state === "online") return <StatusBadge role="status" size="lg" tone="positive" detail={`seen ${lastSeen ? ago(lastSeen) : "just now"}`}>Online</StatusBadge>
  const seen = lastSeen && (Date.now() - Date.parse(lastSeen) < 86_400_000 ? time(lastSeen) : ago(lastSeen))
  return <StatusBadge role="status" size="lg" tone="warning" detail={seen ? `last seen ${seen}` : undefined}>Offline</StatusBadge>
}

/** The page on the screen in a frame, with every page below it to preview. */
function NowShowing({ display, state, screen, snapshot, loading, owner }: {
  display: Display; state?: ScreenState; screen: DisplayScreen; snapshot: V1RuntimeSnapshot | null; loading: boolean; owner: boolean
}) {
  const { time } = useClock()
  const configuration = snapshot?.configuration
  // The screen's page counts only when it shows the published revision; otherwise Home stands in.
  const showingPage = screen?.showing && screen.showing.revisionId === display.activeRevisionId ? screen.showing.pageId : null
  const onScreen = state === "none" ? configuration?.homePageId : showingPage ?? configuration?.homePageId
  const [selected, setSelected] = useState<string | null>(null)
  const shown = selected ?? onScreen ?? null
  // The strip shows the pages the screen rotates through; a cover it is showing still fills the frame.
  const list = configuration ? rotationPages(configuration) : []
  const current = (configuration ? orderedPages(configuration) : []).find(page => page.id === shown) ?? list[0]
  const since = screen?.showing?.since
  const previewing = Boolean(selected && selected !== onScreen)
  const caption = !state ? "" : previewing ? "Preview · not on the screen"
    : state === "online" ? `On screen now${since ? ` · since ${time(since)}` : ""}`
      : state === "offline" ? `Last thing it showed${since ? ` · ${time(since)}` : ""}`
        : "Preview of the Home page · not on a screen yet"
  const still = useStillSnapshot(snapshot)
  const profile = configuration?.profiles[configuration.defaultOrientation] ?? display.profile
  const ratio = profile ? profile.widthCssPx / profile.heightCssPx : 5 / 3

  if (!display.activeRevisionId) return <DisplaySection title="Preview">
    <EmptyState icon={<StudioIcon icon={DisplayIcon} />} title="Not published yet"
      description="Design its pages in the editor, then publish them to show them on the screen."
      action={<Button variant="outline" render={<Link to={`/displays/${display.id}/editor`} />}>Open editor<StudioIcon icon={ArrowRight02Icon} /></Button>} />
  </DisplaySection>
  if (!owner) return null

  return <DisplaySection title={state === "none" || previewing ? "Preview" : "Now showing"} aside={<span className="text-xs text-haku-tertiary">{caption}</span>}>
    <div className={cn("grid justify-items-center gap-6 px-4 pt-7", (still ? list.length > 1 : loading) ? "pb-4" : "pb-7")}>
      {/* As wide as the card allows, up to a height that keeps a portrait screen and its pages in view together. */}
      <DisplayBezel size={bezel} style={{ width: `min(100% - ${2 * bezel}px, 40rem, 28rem * ${ratio})` }}>
        <div className="bg-[#0b0c0e]" style={{ aspectRatio: ratio }}>
          {snapshot && current ? <div className={cn(state === "offline" && !selected && "opacity-60 saturate-50")}>
            <PageMiniature displayId={display.id} snapshot={snapshot} pageId={current.id} moving />
          </div> : <div className="grid size-full place-items-center text-xs text-white/60">{loading ? <Spinner /> : "Preview unavailable"}</div>}
        </div>
        {snapshot && current && state === "offline" && !selected && <span className="absolute right-3 bottom-3 rounded-full bg-black/70 px-2.5 py-1 text-xs text-white backdrop-blur">Last known</span>}
      </DisplayBezel>
      {!still && loading && <PageStripSkeleton ratio={ratio} />}
      {still && list.length > 1 && <ul aria-label="Pages" className="m-0 flex w-full list-none flex-wrap justify-center gap-1 p-0">
        {list.map(page => {
          const active = current?.id === page.id
          const showing = page.id === onScreen && state !== "none"
          return <li key={page.id} style={{ width: pageWidth(ratio) }}><button type="button" aria-pressed={active} onClick={() => setSelected(page.id === onScreen ? null : page.id)}
            className={cn("grid w-full gap-1.5 rounded-lg p-1.5 text-start outline-none focus-visible:ring-2 focus-visible:ring-ring", active ? "bg-accent" : "hover:bg-accent/50")}>
            <span className={cn("block overflow-hidden rounded-md border bg-black", active ? "border-cta" : "border-haku-divider")}>
              <WhileNear ratio={ratio}><PageMiniature displayId={display.id} snapshot={still} pageId={page.id} /></WhileNear>
            </span>
            <span className="flex min-w-0 items-center gap-1.5 px-0.5 text-xs">
              {page.id === configuration!.homePageId && <StudioIcon icon={Home01Icon} className="size-3.5 shrink-0 text-haku-tertiary" aria-label="Home page" />}
              <span className="truncate" title={page.name}>{page.name}</span>
              {showing && <span role="img" aria-label={state === "offline" ? "Last shown" : "Showing"}
                className={cn("ms-auto size-1.5 shrink-0 rounded-full", state === "offline" ? "bg-warning" : "bg-haku-positive")} />}
            </span>
          </button></li>
        })}
      </ul>}
    </div>
  </DisplaySection>
}

/**
 * Draws a page only while it is within a screen of the window, so a phone holds the pages around it however many the
 * display has. Without IntersectionObserver (tests) it always draws.
 */
function WhileNear({ ratio, children }: { ratio: number; children: ReactNode }) {
  const box = useRef<HTMLSpanElement>(null)
  const [near, setNear] = useState(() => typeof IntersectionObserver === "undefined")
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return
    const observer = new IntersectionObserver(entries => setNear(entries.at(-1)!.isIntersecting), { rootMargin: "100% 0px" })
    observer.observe(box.current!)
    return () => observer.disconnect()
  }, [])
  return <span ref={box} className="block" style={{ aspectRatio: ratio }}>{near && children}</span>
}

const bezel = 10

const stillMs = 60_000

/**
 * The snapshot as it was up to a minute ago. New values arrive as often as every second and redrawing every page for
 * each is slow, so only the large preview follows them. A newly published revision shows at once.
 */
function useStillSnapshot(snapshot: V1RuntimeSnapshot | null) {
  const latest = useRef(snapshot)
  const [still, setStill] = useState(snapshot)
  if (still?.revisionId !== snapshot?.revisionId) setStill(snapshot)
  useEffect(() => { latest.current = snapshot }, [snapshot])
  useEffect(() => {
    const timer = setInterval(() => setStill(latest.current), stillMs)
    return () => clearInterval(timer)
  }, [])
  return still
}

/** What the screen has beside what the draft holds. */
function Publication({ display, configuration, publishedAt, screen, checking }: {
  display: Display; configuration?: Configuration; publishedAt: string | null; screen: DisplayScreen; /** Whether the screen is still being asked. */ checking: boolean
}) {
  const { day } = useClock()
  const draft = useQuery({ queryKey: keys.draft(display.id), queryFn: ({ signal }) => studioApi.draft(display.id, signal) })
  const changes = draft.data ? publicationChanges(draft.data.configuration, configuration).length : undefined
  const delivered = screen?.showing?.revisionId === display.activeRevisionId
  const [history, setHistory] = useState(false)
  const historyButton = useRef<HTMLButtonElement>(null)
  const phone = useMediaQuery("(width < 768px)")
  return <DisplaySection title="Publication" aside={<>
    <Button ref={historyButton} variant="ghost" size="xs" className="text-haku-secondary" disabled={!display.activeRevisionId}
      onClick={() => setHistory(true)}><StudioIcon icon={HistoryIcon} />History</Button>
    <ResponsiveOverlay phone={phone} open={history} onOpenChange={setHistory} onOpenChangeComplete={() => {}} finalFocus={historyButton}
      title="Publication history"
      footer={<Button variant="ghost" onClick={() => setHistory(false)}>Close</Button>}>
      <PublicationHistory display={display} />
    </ResponsiveOverlay>
  </>}>
    <div className="grid sm:grid-cols-2">
      <div className="grid content-start gap-1 border-b border-haku-divider-subtle px-4 py-3.5 sm:border-e sm:border-b-0">
        <span className={factLabel}>{screen || checking ? "On the screen" : "Published"}</span>
        <span className="text-sm">{display.activeRevisionId ? `r·${display.activeRevisionId.slice(0, 7)}${publishedAt ? ` · ${day(publishedAt)}` : ""}` : "Not published"}</span>
        {display.activeRevisionId && checking && <TextSkeleton line="text-xs" className="w-32" />}
        {display.activeRevisionId && screen && <span className="text-xs text-haku-secondary">{delivered ? "Delivered to the screen" : "Not delivered yet"}</span>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5">
        <div className="grid gap-1">
          <span className={factLabel}>Draft</span>
          <span className="text-sm">{changes === undefined ? draft.isError ? "Draft unavailable" : <TextSkeleton className="w-40" />
            : changes === 0 ? "No unpublished changes" : `${changes} unpublished ${changes === 1 ? "change" : "changes"}`}</span>
        </div>
        {Boolean(changes) && <Button variant="outline" size="sm" render={<Link to={`/displays/${display.id}/editor`} />}><StudioIcon icon={CloudUploadIcon} />Review & publish</Button>}
      </div>
    </div>
  </DisplaySection>
}

/** The browser paired with the display, or the code entry that pairs one (replaces the Pairing card and launch URL). */
function ScreenCard({ display, screen, onPair }: { display: Display; screen: ReturnType<typeof useDisplayScreen>; onPair: (code?: string) => void }) {
  const [code, setCode] = useState("")
  const [copied, setCopied] = useState("")
  // The pairing the Owner reviewed when the confirmation opened, so a screen paired meanwhile isn't the one unpaired.
  const [unpairing, setUnpairing] = useState<string | null>(null)
  const unpairOpen = unpairing !== null
  const input = useRef<HTMLInputElement>(null)
  const settings = useDisplaySettings(display.id)
  const { day } = useClock()
  const client = useQueryClient()
  const unpair = useMutation({
    mutationFn: (pairingId: string) => studioApi.revokePairing(display.id, pairingId),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: keys.screen(display.id) })
      void client.invalidateQueries({ queryKey: ["owner", "activity"] })
      setUnpairing(null)
    },
  })
  const reload = useMutation({
    mutationFn: () => studioApi.reloadScreen(display.id),
    onSuccess: () => void client.invalidateQueries({ queryKey: ["owner", "activity"] }),
  })
  const auth = useAuthState()
  const address = kioskUrl()
  const kiosk = <div className="grid gap-2 border-t border-haku-divider-subtle px-4 py-3">
    <span className="text-xs text-haku-secondary">Kiosk address, the same for every screen</span>
    <CopyField label="Kiosk address" value={address} input={input}
      onCopy={() => void copyFieldValue(address, input).then(ok => setCopied(ok ? "Kiosk address copied." : "Kiosk address selected. Press ⌘C or Ctrl+C to copy it."))} />
    <span role="status" className={copied ? "text-xs text-haku-secondary" : "sr-only"}>{copied}</span>
    {auth.data?.encrypted === false && <p className="m-0 text-xs text-haku-secondary">Without HTTPS, a screen that restarts can’t show its pages until it reaches Haku. <HttpsGuide /></p>}
  </div>

  if (screen.isPending) return <DisplaySection title="Screen"><Loading label="screen"><ScreenRows /></Loading></DisplaySection>
  if (screen.isError) return <DisplaySection title="Screen">
    <div className="grid gap-2 p-4">
      <Alert variant="error">{problemMessage(screen.error)}</Alert>
      <Button variant="outline" className="justify-self-start" onClick={() => void screen.refetch()}><StudioIcon icon={ReloadIcon} />Try again</Button>
    </div>
  </DisplaySection>

  const paired = screen.data
  if (!paired) {
    const complete = code.length === displayRequestCodeLength
    return <DisplaySection title="Screen">
      <form className="grid gap-4 p-4" onSubmit={event => { event.preventDefault(); if (complete) onPair(code) }}>
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-dashed border-haku-divider text-haku-tertiary"><StudioIcon icon={DisplayIcon} strokeWidth={1.5} /></span>
          <p className="m-0 text-sm text-haku-secondary">Open <span className="font-mono text-haku-primary">{address}</span> on the screen, then enter the code it shows.</p>
        </div>
        <OTPField length={displayRequestCodeLength} validationType="alphanumeric" className="font-mono" aria-label="Code on the screen"
          value={code} normalizeValue={normalizeDisplayRequestCode} onValueChange={value => setCode(normalizeDisplayRequestCode(value))}>
          {[0, 1, 2].map(index => <OTPFieldInput key={index} className="font-mono uppercase" />)}
          <OTPFieldSeparator />
          {[3, 4, 5].map(index => <OTPFieldInput key={index} className="font-mono uppercase" />)}
        </OTPField>
        <Button type="submit" variant="jade" disabled={!complete} className="justify-self-start">Pair screen</Button>
      </form>
    </DisplaySection>
  }

  const online = paired.online
  const rows: [string, string][] = [
    ["Screen", paired.screen ? screenSize(paired.screen) : "Not reported yet"],
    ["Appearance", settings.data ? appearanceSummary(settings.data.settings) : "…"],
    ["Brightness", settings.data ? `${settings.data.settings.brightness}%` : "…"],
    ["App version", paired.appVersion ?? "Not reported yet"],
  ]
  return <AlertDialog open={unpairOpen} onOpenChange={next => { if (!unpair.isPending) setUnpairing(next ? screen.data?.pairingId ?? null : null) }}>
    <DisplaySection title="Screen">
      <div className="flex items-center gap-3 px-4 py-3.5">
        <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-lg border",
          online ? "border-haku-positive/40 bg-haku-positive/10 text-haku-positive" : "border-warning/40 bg-warning/10 text-warning")}>
          <StudioIcon icon={online ? DisplayIcon : WifiDisconnected01Icon} strokeWidth={1.5} />
        </span>
        <div className="grid min-w-0 gap-0.5">
          <span className="text-sm">{clientLabel(paired.client)}</span>
          <span className="truncate font-mono text-[11px] text-haku-tertiary">{paired.client.address} · paired {day(paired.pairedAt)}</span>
        </div>
      </div>
      {!online && <div className="px-4 pb-3"><Alert variant="warning">
        <StudioIcon icon={WifiDisconnected01Icon} />
        <AlertTitle>Offline for {duration(paired.lastSeenAt)}</AlertTitle>
        <AlertDescription>It keeps showing its saved pages. Check its power and Wi-Fi.</AlertDescription>
      </Alert></div>}
      <dl className="m-0 border-t border-haku-divider-subtle">
        {rows.map(([key, value]) => <div key={key} className="grid grid-cols-[7rem_minmax(0,1fr)] items-center gap-3 border-b border-haku-divider-subtle px-4 py-2.5 last:border-b-0">
          <dt className="text-xs text-haku-secondary">{key}</dt><dd className="m-0 truncate text-[13px]">{value}</dd>
        </div>)}
      </dl>
      {kiosk}
      <div className="flex flex-wrap gap-2 border-t border-haku-divider-subtle px-4 py-3">
        <Button variant="outline" size="sm" onClick={() => onPair()}><StudioIcon icon={DisplayIcon} />Replace screen</Button>
        <AlertDialogTrigger render={<Button variant="destructive-outline" size="sm" />}><StudioIcon icon={LinkOffIcon} />Unpair</AlertDialogTrigger>
        {online && <Button variant="outline" size="sm" className="ms-auto" loading={reload.isPending} onClick={() => reload.mutate()}>
          <StudioIcon icon={ReloadIcon} />Reload
        </Button>}
      </div>
      {(reload.isSuccess || reload.isError) && <p role="status" className={cn("m-0 px-4 pb-3 text-xs", reload.isError ? "text-destructive-foreground" : "text-haku-secondary")}>
        {reload.isError ? problemMessage(reload.error) : reload.data.delivered ? "The screen is reloading." : "The screen is offline, so nothing was sent."}
      </p>}
    </DisplaySection>
    <AlertDialogPopup>
      <AlertDialogHeader>
        <AlertDialogTitle>Unpair this screen?</AlertDialogTitle>
        <AlertDialogDescription className="wrap-anywhere">
          The browser on {display.name} loses access and shows a new code when it next reaches Haku. The display and its pages stay ready for another screen.
        </AlertDialogDescription>
        {unpair.isError && <Alert variant="error">{problemMessage(unpair.error, "revoke-pairing")}</Alert>}
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogClose render={<Button variant="ghost" disabled={unpair.isPending} />}>Cancel</AlertDialogClose>
        <Button variant="destructive-outline" loading={unpair.isPending} onClick={() => { if (unpairing) unpair.mutate(unpairing) }}>Unpair screen</Button>
      </AlertDialogFooter>
    </AlertDialogPopup>
  </AlertDialog>
}

const activityTones: Record<string, "positive" | "warning" | "neutral"> = {
  "display.publish": "positive", "pairing.claim": "positive", "display.request.approve": "positive", "pairing.revoke": "warning", "pairing.unpair": "warning",
}

/** Recent audit events that name this display. */
function Activity({ displayId }: { displayId: string }) {
  const { day } = useClock()
  const activity = useQuery({
    // Close to live: a light read every few seconds while the page is visible (TanStack pauses it in the background).
    queryKey: ["owner", "activity", "display", displayId], refetchInterval: 60_000,
    queryFn: ({ signal }) => studioApi.displayActivity(displayId, null, signal, 6),
  })
  const events = activity.data?.items ?? []
  return <DisplaySection title="Activity" aside={<Button variant="ghost" size="xs" className="text-haku-secondary" render={<Link to={`/activity?target=${displayId}`} />}>See all<StudioIcon icon={ArrowRight02Icon} /></Button>}>
    {activity.isError ? <p className="m-0 p-4 text-xs text-haku-secondary">{problemMessage(activity.error)}</p>
      : activity.isPending ? <Loading label="activity"><ActivityRows /></Loading>
        : events.length ? <ul aria-label="Activity" className="m-0 grid list-none gap-3 p-4 text-xs">
          {events.map(event => {
            const tone = activityTones[event.action] ?? "neutral"
            return <li key={event.id} className="flex items-baseline gap-2.5">
              <span aria-hidden className={cn("size-1.5 shrink-0 self-center rounded-full", tone === "positive" ? "bg-haku-positive" : tone === "warning" ? "bg-warning" : "bg-haku-tertiary")} />
              <span className="min-w-0 flex-1 text-haku-secondary">{Object.hasOwn(actionLabels, event.action) ? actionLabels[event.action] : event.action}</span>
              <time className="shrink-0 font-mono text-haku-tertiary" dateTime={event.at}>{day(event.at)}</time>
            </li>
          })}
        </ul> : <p className="m-0 p-4 text-xs text-haku-secondary">Nothing in the last 30 days.</p>}
  </DisplaySection>
}
