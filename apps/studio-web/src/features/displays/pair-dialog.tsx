import {
  ArrowDown01Icon,
  ArrowRight02Icon,
  ArrowUpRight01Icon,
  AlertCircleIcon as CircleAlertIcon,
  CheckmarkCircle02Icon as CircleCheckIcon,
  Copy01Icon,
  InformationCircleIcon as InfoIcon,
  ReloadIcon,
} from "@hugeicons/core-free-icons"
import { StudioIcon } from "@/components/haku/icon"
import { useCallback, useEffect, useRef, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { studioApi, type Display, type Pairing, type PairLink } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { keys } from "@/api/queries"
import { CopyField, copyFieldValue } from "@/components/haku/copy-field"
import { QrCode } from "@/components/haku/qr-code"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { useMediaQuery } from "@/shell/use-media-query"

type Attempt =
  | { kind: "loading" }
  | { kind: "error"; error: unknown }
  | { kind: "link"; link: PairLink; before: Set<string> }

function newPairing(items: Pairing[] | undefined, attempt: Attempt) {
  return attempt.kind === "link" && items?.find(pairing => !attempt.before.has(pairing.id) && pairing.revokedAt === null)
}

export function PairDialog({ display, replacement, open, onOpenChange, onDismissed, onViewDetails, finalFocus }: {
  display: Display
  replacement?: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  onDismissed: () => void
  onViewDetails?: () => void
  finalFocus: () => HTMLElement | null
}) {
  const phone = useMediaQuery("(width < 768px)")
  const queryClient = useQueryClient()
  const [attempt, setAttempt] = useState<Attempt>({ kind: "loading" })
  const [expired, setExpired] = useState(false)
  const [feedback, setFeedback] = useState("")
  const input = useRef<HTMLInputElement>(null)
  const heading = useRef<HTMLSpanElement>(null)
  const requested = useRef(false)
  const pending = useRef(false)
  const viewAfterDismissal = useRef(false)

  const start = useCallback(async () => {
    if (pending.current) return
    pending.current = true
    setAttempt({ kind: "loading" })
    setExpired(false)
    setFeedback("")
    try {
      const before = await studioApi.pairings(display.id)
      const link = await studioApi.createPairingLink(display.id)
      queryClient.setQueryData(keys.pairings(display.id), before)
      setAttempt({ kind: "link", link, before: new Set(before.map(pairing => pairing.id)) })
    } catch (error) {
      setAttempt({ kind: "error", error })
    } finally {
      pending.current = false
    }
  }, [display.id, queryClient])

  useEffect(() => {
    if (!open || requested.current) return
    requested.current = true
    void start()
  }, [open, start])

  const link = attempt.kind === "link" ? attempt.link : null
  const pairings = useQuery({
    queryKey: keys.pairings(display.id),
    queryFn: ({ signal }) => studioApi.pairings(display.id, signal),
    enabled: open && Boolean(link) && !expired,
    refetchOnWindowFocus: false,
    refetchInterval: query => !open || expired || newPairing(query.state.data, attempt) ? false : 3_000,
    refetchIntervalInBackground: true,
  })
  const paired = newPairing(pairings.data, attempt)

  useEffect(() => {
    if (!open || !link || paired) return
    const timer = window.setTimeout(() => setExpired(true), Math.max(0, Date.parse(link.expiresAt) - Date.now()))
    return () => window.clearTimeout(timer)
  }, [open, link, paired])

  useEffect(() => {
    if (!paired) return
    void queryClient.invalidateQueries({ queryKey: keys.display(display.id), exact: true })
    void queryClient.invalidateQueries({ queryKey: keys.displays(display.spaceId) })
  }, [paired, queryClient, display.id, display.spaceId])

  async function copyLink(url: string) {
    setFeedback(await copyFieldValue(url, input)
      ? "Pairing link copied."
      : "Pairing link selected. Press ⌘C or Ctrl+C to copy it.")
  }

  const nativeShare = typeof navigator.share === "function"
  async function shareLink(url: string) {
    if (nativeShare) {
      try {
        await navigator.share({ title: "Pair display", url })
        return
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return
      }
    }
    await copyLink(url)
  }

  const title = replacement ? `Pair a replacement for ${display.name}` : `Pair ${display.name}`
  const done = <Button variant={phone || paired && onViewDetails ? "outline" : "jade"} onClick={() => onOpenChange(false)}>Done</Button>
  const activeLink = link && !expired && !paired ? link : null
  let footer = done

  if (paired && onViewDetails) {
    footer = <>{!phone && done}<Button variant="jade" onClick={() => { viewAfterDismissal.current = true; onOpenChange(false) }}>
      View display details<StudioIcon icon={ArrowRight02Icon} />
    </Button>{phone && done}</>
  } else if (attempt.kind === "error" || expired && !paired) {
    footer = <><Button variant="jade" onClick={() => void start()}>
      <StudioIcon icon={ReloadIcon} />{expired ? "Create a new link" : "Try again"}
    </Button>{done}</>
  } else if (activeLink) {
    footer = <>{phone
      ? <Button variant="jade" onClick={() => void shareLink(activeLink.pairingUrl)}>
        {!nativeShare && <StudioIcon icon={Copy01Icon} />}Share link{nativeShare && <StudioIcon icon={ArrowDown01Icon} />}
      </Button>
      : <Button variant="outline" render={<a href={activeLink.pairingUrl} target="_blank" rel="noreferrer" />}>
        Open pairing link<StudioIcon icon={ArrowUpRight01Icon} />
      </Button>}{done}</>
  }

  return (
    <ResponsiveOverlay phone={phone} open={open} onOpenChange={onOpenChange}
      onOpenChangeComplete={next => {
        if (next) return
        onDismissed()
        if (viewAfterDismissal.current) onViewDetails?.()
      }}
      title={<span className="block outline-none" tabIndex={-1} ref={heading}>{title}</span>}
      description={replacement
        ? "Open this link on the new browser. The current browser keeps working until the link is used."
        : phone ? "Open this link on the display’s browser, or scan the code with it." : "Open this link on the display’s browser, then confirm pairing there."}
      initialFocus={heading} finalFocus={() => viewAfterDismissal.current ? false : finalFocus()} pairing footer={footer}
    >
      {attempt.kind === "loading" && <p role="status" className="flex items-center gap-2"><Spinner />Creating a pairing link…</p>}
      {attempt.kind === "error" && <Alert variant="error">
        <StudioIcon icon={CircleAlertIcon} aria-hidden />
        <AlertTitle>{problemMessage(attempt.error, "pairing-link")}</AlertTitle>
        {!replacement && <AlertDescription>{display.name} is saved. Try again to create its pairing link.</AlertDescription>}
      </Alert>}
      {paired ? <Alert role="status" variant="success">
        <StudioIcon icon={CircleCheckIcon} aria-hidden />
        <AlertTitle>{display.name} is paired.</AlertTitle>
        <AlertDescription>{display.activeRevisionId ? "It shows its published pages now." : "It shows its pages after the first publication."}</AlertDescription>
      </Alert> : expired ? <Alert role="status" variant="warning">
        <StudioIcon icon={CircleAlertIcon} aria-hidden />
        <AlertTitle>This pairing link expired.</AlertTitle>
        <AlertDescription>Create a new link to pair {display.name}.</AlertDescription>
      </Alert> : null}
      {activeLink && <div className="grid justify-items-center gap-4 md:grid-cols-[auto_minmax(0,1fr)] md:items-start md:gap-5">
        <QrCode value={activeLink.pairingUrl} label="QR code for the pairing link" />
        <div className="grid w-full min-w-0 gap-2">
          <span aria-hidden className="hidden text-sm font-medium md:block">Pairing link</span>
          <CopyField value={activeLink.pairingUrl} label="Pairing link" input={input} onCopy={() => void copyLink(activeLink.pairingUrl)} />
          <p className="text-sm text-muted-foreground">
            Works once. Expires at {new Date(activeLink.expiresAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.
            {!pairings.isError && <span className="md:hidden"> Waiting for the display to confirm…</span>}
          </p>
          <Alert variant={pairings.isError ? "error" : "info"} role={pairings.isError ? "alert" : "status"}
            className={pairings.isError ? undefined : "hidden md:grid"}>
            <StudioIcon icon={InfoIcon} aria-hidden />
            <AlertTitle>{pairings.isError ? "Couldn’t check the pairing status." : "Waiting for the display to confirm."}</AlertTitle>
            <AlertDescription>{pairings.isError ? "Studio will keep checking while the link is active." : "This updates when the browser confirms pairing."}</AlertDescription>
          </Alert>
          <p role="status" className={feedback ? "text-sm text-muted-foreground" : "sr-only"}>{feedback}</p>
        </div>
      </div>}
    </ResponsiveOverlay>
  )
}
