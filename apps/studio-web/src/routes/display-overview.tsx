import { ArrowUpRight, PencilLine, QrCode, Trash2 } from "lucide-react"
import { useEffect, useRef, useState, type ReactNode } from "react"
import { Link } from "react-router"
import { CopyField, copyFieldValue } from "@/components/haku/copy-field"
import {
  AlertDialog, AlertDialogClose, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader,
  AlertDialogPopup, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Button } from "@/components/ui/button"
import { Card, CardFooter, CardHeader, CardPanel, CardTitle } from "@/components/ui/card"
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs"
import { cn } from "@/lib/utils"
import { StatusBadge } from "@/shell/status-badge"
import { useMediaQuery } from "@/shell/use-media-query"
import { fixtureLaunchUrl, type DisplayFixture } from "./displays-fixture-data"
import { DisplaysOverlay } from "./displays-overlay"

const sectionLabel = "font-mono text-xs tracking-[0.1em] text-haku-tertiary uppercase"

function DetailSection({ title, compact, children, footer }: {
  title: string
  compact?: boolean
  children: ReactNode
  footer?: ReactNode
}) {
  if (compact) {
    return (
      <section>
        <h2 className={cn(sectionLabel, "mb-2")}>{title}</h2>
        {children}
        {footer && <div className="mt-3">{footer}</div>}
      </section>
    )
  }
  return (
    <Card render={<section />}>
      <CardHeader className="border-b border-haku-divider-subtle px-4 py-4">
        <CardTitle render={<h2 />}>{title}</CardTitle>
      </CardHeader>
      <CardPanel className="p-0">{children}</CardPanel>
      {footer && <CardFooter className="border-t border-haku-divider-subtle p-4">{footer}</CardFooter>}
    </Card>
  )
}

function DetailRow({ label, children, meta, mono }: {
  label: string
  children: ReactNode
  meta?: string
  mono?: boolean
}) {
  return (
    <div className="grid min-h-11 grid-cols-[min(9rem,44%)_minmax(0,1fr)] items-center gap-x-3 border-b border-haku-divider-subtle px-4 py-2 sm:grid-cols-[minmax(0,9rem)_minmax(0,1fr)] sm:last:border-b-0">
      <dt className="text-xs text-haku-secondary">{label}</dt>
      <dd className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <div className={cn("min-w-0 wrap-anywhere", mono && "font-mono text-xs")}>{children}</div>
        {meta && <span className="text-xs text-haku-secondary">{meta}</span>}
      </dd>
    </div>
  )
}

function displayGrid(profile: NonNullable<DisplayFixture["profile"]>) {
  return profile.orientation === "Landscape" ? "10 × 6" : "6 × 10"
}

function DisplayStatus({ display, compact }: { display: DisplayFixture; compact: boolean }) {
  const { profile, publication, draft } = display
  const connection = display.online ? "Online" : display.paired ? "Offline" : "Unpaired"
  const lastSeen = display.lastSeen === "Never" ? "Never seen" : `Last seen ${display.lastSeen.toLowerCase()}`
  const profileLabel = profile ? [profile.size, compact ? null : profile.orientation.toLowerCase(), displayGrid(profile)].filter(Boolean).join(" · ") : "Profile pending"
  const published = [display.published, publication?.date, !compact && publication?.time].filter(Boolean).join(" · ")
  const changes = draft ? `${draft.changes} ${draft.changes === 1 ? "change" : "changes"}` : "No changes"
  return (
    <DetailSection title="Status" compact={compact}>
      <dl>
        <DetailRow label="Connection" meta={lastSeen}>
          {compact ? connection : <StatusBadge tone={display.online ? "positive" : "neutral"}>{connection}</StatusBadge>}
        </DetailRow>
        <DetailRow label="Profile" mono={Boolean(profile)}>{profileLabel}</DetailRow>
        <DetailRow label="Space">{display.space}</DetailRow>
        <DetailRow label="Published" mono={Boolean(published)} meta={publication && `by ${publication.author}`}>{published || "Not published"}</DetailRow>
        <DetailRow label="Draft" meta={draft && `Edited ${draft.edited}`}>
          {compact || !draft ? changes : <StatusBadge>{changes}</StatusBadge>}
        </DetailRow>
      </dl>
    </DetailSection>
  )
}

function DisplayPairing({ display, compact, onRevoke }: {
  display: DisplayFixture
  compact: boolean
  onRevoke: () => void
}) {
  const phoneOverlay = useMediaQuery("(width < 768px)")
  const [pairingMounted, setPairingMounted] = useState(false)
  const [pairingOpen, setPairingOpen] = useState(false)
  const [copyFeedback, setCopyFeedback] = useState("")
  const pairButton = useRef<HTMLButtonElement>(null)
  const revokeButton = useRef<HTMLButtonElement>(null)
  const launchInput = useRef<HTMLInputElement>(null)
  const launchUrl = fixtureLaunchUrl(display)

  async function copyLaunch() {
    const copied = await copyFieldValue(launchUrl, launchInput)
    setCopyFeedback(copied ? "Launch URL copied." : "Launch URL selected. Press ⌘C or Ctrl+C to copy it.")
  }

  const launchField = <CopyField value={launchUrl} label="Launch URL" input={launchInput} onCopy={copyLaunch} />
  const pairActions = (
    <div className="grid w-full grid-cols-2 gap-4 sm:flex sm:flex-wrap sm:gap-2">
      <Button ref={pairButton} variant={display.paired ? "outline" : "jade"} size={compact ? "default" : "sm"}
        className={display.paired ? undefined : "col-span-2"} onClick={() => { setPairingMounted(true); setPairingOpen(true) }}>
        <QrCode aria-hidden />{display.paired ? "Pair replacement" : "Pair display"}
      </Button>
      {display.paired && <AlertDialogTrigger render={<Button ref={revokeButton} variant="destructive-outline" size={compact ? "default" : "sm"} aria-label="Revoke pairing" />}>
        <Trash2 aria-hidden />{compact ? "Revoke" : "Revoke pairing"}
      </AlertDialogTrigger>}
    </div>
  )

  return (
    <>
      <AlertDialog>
        <DetailSection title="Pairing" compact={compact} footer={pairActions}>
          {compact ? (
            <div className="grid gap-2">
              <p className="text-sm text-haku-secondary">
                {display.pairedSince ? `Paired since ${display.pairedSince}` : display.paired ? "Paired" : "Unpaired"}
              </p>
              {launchField}
            </div>
          ) : (
            <dl>
              <DetailRow label="Status">{display.paired ? "Paired" : "Unpaired"}</DetailRow>
              {display.pairedSince && <DetailRow label="Paired since">{display.pairedSince}</DetailRow>}
              <div className="grid min-h-11 grid-cols-[minmax(0,9rem)_minmax(0,1fr)] items-center gap-x-3 px-4 py-2">
                <dt className="text-xs text-haku-secondary">Launch URL</dt>
                <dd className="min-w-0">{launchField}</dd>
              </div>
            </dl>
          )}
          <p role="status" className={copyFeedback ? "px-4 pb-2 text-xs text-haku-secondary" : "sr-only"}>{copyFeedback}</p>
        </DetailSection>
        <AlertDialogPopup finalFocus={() => revokeButton.current ?? pairButton.current}>
          <AlertDialogHeader>
            <AlertDialogTitle>Revoke this browser pairing?</AlertDialogTitle>
            <AlertDialogDescription>
              The browser for {display.name} loses access. The display and its publication stay ready for a new pairing.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="ghost" />}>Cancel</AlertDialogClose>
            <AlertDialogClose render={<Button variant="destructive" />} onClick={onRevoke}>Revoke browser</AlertDialogClose>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
      {pairingMounted && <DisplaysOverlay overlay={{ kind: "pair", display }} phone={phoneOverlay}
        open={pairingOpen} onOpenChange={setPairingOpen} onDismissed={() => setPairingMounted(false)}
        finalFocus={() => pairButton.current} />}
    </>
  )
}

function DisplayActivity({ activity }: { activity: NonNullable<DisplayFixture["activity"]> }) {
  return (
    <DetailSection title="Activity">
      <ul className="grid gap-3 px-4 py-4 text-xs text-haku-secondary">
        {activity.map(event => (
          <li key={`${event.label}-${event.date}`} className="flex items-baseline gap-2.5">
            <span aria-hidden className={cn("size-1.5 shrink-0 self-center rounded-full", {
              "bg-haku-positive": event.tone === "positive",
              "bg-haku-tertiary": event.tone === "neutral",
              "bg-info": !event.tone,
            })} />
            <span className="min-w-0 flex-1 wrap-anywhere">{event.label}</span>
            <span className="shrink-0 font-mono">{event.date}</span>
          </li>
        ))}
      </ul>
    </DetailSection>
  )
}

export function DisplayOverview({ display, displaysPath, isOwner, onRevoke }: {
  display: DisplayFixture
  displaysPath: string
  isOwner: boolean
  onRevoke: () => void
}) {
  const compact = useMediaQuery("(width < 640px)")
  const desktop = useMediaQuery("(min-width: 1024px)")
  const heading = useRef<HTMLHeadingElement>(null)
  const activity = compact ? undefined : display.activity
  const profile = display.profile
  const summary = profile ? [profile.orientation, profile.size, displayGrid(profile), display.space].join(" · ") : display.space

  useEffect(() => { heading.current?.focus() }, [])

  return (
    <div className="px-4 pt-4 pb-10 sm:px-6 lg:px-10 lg:pt-7">
      {!desktop && <nav aria-label="Breadcrumb" className="mb-2 text-xs text-haku-secondary">
        <Link to={displaysPath} className="rounded-sm hover:underline focus-visible:ring-2 focus-visible:ring-ring">Displays</Link>
        <span aria-hidden className="ms-2">/</span>
      </nav>}
      <header className="mb-4 sm:mb-5 sm:flex sm:items-center sm:justify-between sm:gap-4">
        <div className="min-w-0">
          <h1 tabIndex={-1} ref={heading} className="wrap-anywhere text-2xl leading-8 font-normal outline-none">{display.name}</h1>
          <p className="mt-1 text-sm text-haku-secondary sm:mt-2">{summary}</p>
        </div>
        <div className="mt-1.5 grid grid-cols-2 gap-4 sm:mt-0 sm:flex sm:shrink-0 sm:gap-2">
          <Button variant="outline" render={<a href={fixtureLaunchUrl(display)} target="_blank" rel="noreferrer" />}>
            <ArrowUpRight aria-hidden />Open display
          </Button>
          {compact ? <Button variant="outline" disabled>Preview pages</Button> :
            <Button variant="jade" disabled><PencilLine aria-hidden />Open editor</Button>}
        </div>
      </header>
      <Tabs defaultValue="overview" className="gap-0">
        <div className="-mx-4 overflow-x-auto border-b border-haku-divider-subtle px-4 sm:mx-0 sm:px-0">
          <TabsList variant="underline" aria-label="Display sections">
            <TabsTab value="overview">Overview</TabsTab>
            <TabsTab value="controls" disabled>Controls</TabsTab>
            <TabsTab value="pages" disabled>Pages</TabsTab>
            <TabsTab value="diagnostics" disabled>Diagnostics</TabsTab>
          </TabsList>
        </div>
        <TabsPanel value="overview" className="mt-9 grid items-start gap-5 sm:mt-6 sm:gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,4fr)]">
          <DisplayStatus display={display} compact={compact} />
          {(isOwner || activity?.length) ? (
            <div className="grid min-w-0 gap-6">
              {isOwner && <DisplayPairing display={display} compact={compact} onRevoke={onRevoke} />}
              {activity?.length ? <DisplayActivity activity={activity} /> : null}
            </div>
          ) : null}
        </TabsPanel>
      </Tabs>
    </div>
  )
}
