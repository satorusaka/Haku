import { useEffect, useRef, useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Alert02Icon, CheckmarkCircle02Icon, InformationCircleIcon, LinkSquare02Icon, Share08Icon } from "@hugeicons/core-free-icons"

import { studioApi, type Display, type PairLink } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { keys, usePairings } from "@/api/queries"
import { CopyField } from "@/components/haku/copy-field"
import { QrCode } from "@/components/haku/qr-code"
import { ResponsiveDialog } from "@/components/haku/responsive-dialog"
import { Icon } from "@/components/icon"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { useIsTablet } from "@/hooks/use-media-query"
import { clockTime } from "@/lib/format"

type PairDialogProps = {
  display: Display
  open: boolean
  onOpenChange: (open: boolean) => void
  /** "first" after creating a display; "replacement" from Overview (D4). */
  mode: "first" | "replacement"
  /** Shown once paired, for first pairing: opens Overview (D4). */
  onViewDetails?: () => void
}

/** Re-renders every second while `active`, so expiry is checked against the clock. */
function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [active])
  return now
}

/**
 * F3 · Pair display (N5 on phones). Creates a ten-minute, single-use link, shows it as a copyable
 * link and a scannable QR code, and waits for the display's browser to confirm. Owner only.
 */
export function PairDialog({ display, open, onOpenChange, mode, onViewDetails }: PairDialogProps) {
  const isTablet = useIsTablet()
  const queryClient = useQueryClient()
  const [link, setLink] = useState<PairLink | null>(null)
  const knownPairings = useRef<Set<string> | null>(null)

  const createLink = useMutation({
    mutationFn: async () => {
      // Remember the pairings that exist before the link, so a new one means this link was redeemed.
      const before = await studioApi.pairings(display.id)
      knownPairings.current = new Set(before.map(pairing => pairing.id))
      return studioApi.createPairingLink(display.id)
    },
    onSuccess: setLink,
  })

  // Create a link each time the dialog opens.
  useEffect(() => {
    if (!open) return
    setLink(null)
    knownPairings.current = null
    createLink.reset()
    createLink.mutate()
  }, [open, display.id])

  const now = useNow(open && Boolean(link))
  const expired = link ? new Date(link.expiresAt).getTime() <= now : false
  const pairings = usePairings(display.id, { enabled: open && Boolean(link) && !expired, poll: true })
  const paired =
    link && knownPairings.current
      ? (pairings.data ?? []).find(pairing => !knownPairings.current!.has(pairing.id) && pairing.revokedAt === null)
      : undefined

  // Once paired, stop polling and refresh what depends on the pairing.
  useEffect(() => {
    if (!paired) return
    void queryClient.invalidateQueries({ queryKey: keys.pairings(display.id) })
    void queryClient.invalidateQueries({ queryKey: keys.display(display.id) })
    void queryClient.invalidateQueries({ queryKey: keys.displays(display.spaceId) })
  }, [paired, queryClient, display.id, display.spaceId])

  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function"
  const title = mode === "replacement" ? `Pair a replacement for ${display.name}` : `Pair ${display.name}`
  const description =
    mode === "replacement"
      ? "Open this link on the new browser. The current browser keeps working until the link is used."
      : isTablet
        ? "Open this link on the display’s browser, then confirm pairing there."
        : "Open this link on the display’s browser, or scan the code with it."

  let status
  if (createLink.isError) {
    status = (
      <Alert variant="danger" role="alert">
        <Icon icon={Alert02Icon} />
        <AlertTitle>{problemMessage(createLink.error, "pairing-link")}</AlertTitle>
        {mode === "first" ? (
          <AlertDescription>{display.name} was created. You can pair it now or later from its details.</AlertDescription>
        ) : null}
      </Alert>
    )
  } else if (paired) {
    status = (
      <Alert variant="success" role="status">
        <Icon icon={CheckmarkCircle02Icon} />
        <AlertTitle>{display.name} is paired.</AlertTitle>
        <AlertDescription>
          {display.activeRevisionId ? "It shows its published pages now." : "It shows its pages after the first publication."}
        </AlertDescription>
      </Alert>
    )
  } else if (expired) {
    status = (
      <Alert variant="warning" role="status">
        <Icon icon={Alert02Icon} />
        <AlertTitle>This pairing link expired.</AlertTitle>
        <AlertDescription>Create a new link to pair {display.name}.</AlertDescription>
      </Alert>
    )
  } else if (link && isTablet) {
    status = (
      <Alert variant="info" role="status">
        <Icon icon={InformationCircleIcon} />
        <AlertTitle>Waiting for the display to confirm.</AlertTitle>
        <AlertDescription>This updates when the browser confirms pairing.</AlertDescription>
      </Alert>
    )
  }

  const expiry = link ? `Works once. Expires at ${clockTime(link.expiresAt)}.` : null
  const showLink = link && !paired && !expired

  const footer = paired ? (
    <>
      {mode === "first" && onViewDetails ? (
        <Button variant="secondary" onClick={() => onOpenChange(false)}>
          Done
        </Button>
      ) : null}
      {mode === "first" && onViewDetails ? (
        <Button onClick={onViewDetails}>View display details</Button>
      ) : (
        <Button onClick={() => onOpenChange(false)}>Done</Button>
      )}
    </>
  ) : (
    <>
      {createLink.isError || expired ? (
        <Button variant="secondary" loading={createLink.isPending} onClick={() => createLink.mutate()}>
          {expired ? "Create a new link" : "Try again"}
        </Button>
      ) : link && !isTablet && canShare ? null : link ? (
        <Button variant="secondary" render={<a href={link.pairingUrl} target="_blank" rel="noreferrer" />} nativeButton={false}>
          <Icon icon={LinkSquare02Icon} />
          Open pairing link
        </Button>
      ) : null}
      {link && !isTablet && canShare && !createLink.isError && !expired ? (
        <>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Done
          </Button>
          {/* N5: on phones the share sheet is the primary way to get the link to the display. */}
          <Button onClick={() => navigator.share({ title: `Pair ${display.name}`, url: link.pairingUrl }).catch(() => {})}>
            <Icon icon={Share08Icon} />
            Share link
          </Button>
        </>
      ) : (
        <Button onClick={() => onOpenChange(false)}>Done</Button>
      )}
    </>
  )

  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange} title={title} description={description} footer={footer} className="sm:max-w-[600px]">
      {showLink || createLink.isPending ? (
        <div className={isTablet ? "flex items-start gap-5" : "grid justify-items-center gap-4"}>
          {link ? (
            <QrCode value={link.pairingUrl} label={`QR code for the pairing link for ${display.name}`} className="size-40 shrink-0" />
          ) : (
            <Skeleton className="size-40 shrink-0" />
          )}
          <div className="grid w-full min-w-0 gap-1.5">
            <label htmlFor="pairing-link" className="font-mono text-studio-label text-text-secondary uppercase">
              Pairing link
            </label>
            {link ? <CopyField id="pairing-link" value={link.pairingUrl} name="pairing link" /> : <Skeleton className="h-8 w-full" />}
            <p className="text-studio-small text-text-secondary" aria-live="polite">
              {link ? (isTablet ? expiry : `${expiry} Waiting for the display to confirm…`) : "Creating a link…"}
            </p>
            {isTablet && status ? <div className="mt-2">{status}</div> : null}
          </div>
        </div>
      ) : null}
      {/* Paired, expired or failed: the status replaces the link. */}
      {!showLink && !createLink.isPending ? status : null}
    </ResponsiveDialog>
  )
}
