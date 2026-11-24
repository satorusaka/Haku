import { useEffect, useRef, useState } from 'react'
import { InformationCircleIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { QRCodeSVG } from 'qrcode.react'
import { CopyField } from '@studio/components/studio'
import { Alert, AlertDescription, AlertTitle } from '@studio/components/ui/alert'
import { Button } from '@studio/components/ui/button'
import { DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@studio/components/ui/dialog'
import { Skeleton } from '@studio/components/ui/skeleton'
import { activePairing, createPairingLink } from './display-api.ts'
import type { Display, PairLink } from './display-api.ts'
import { requestMessage, signedOut } from './requests.ts'

type Attempt = {
  display: Display
  previousPairingId: string | null
  pending: boolean
  link?: PairLink
  error?: unknown
}

export function usePairing(expireSession: () => void) {
  const [attempt, setAttempt] = useState<Attempt | null>(null)
  const generation = useRef(0)
  const busy = useRef(false)

  useEffect(() => () => { generation.current++ }, [])

  function issue(display: Display, previousPairingId: string | null = null) {
    if (busy.current) return
    busy.current = true
    const current = ++generation.current
    const initial = { display, previousPairingId, pending: true }
    setAttempt(initial)
    void createPairingLink(display.id).then(
      link => {
        if (current === generation.current) setAttempt({ ...initial, pending: false, link })
      },
      (error: unknown) => {
        if (current !== generation.current) return
        if (signedOut(error)) expireSession()
        else setAttempt({ ...initial, pending: false, error })
      },
    ).finally(() => { if (current === generation.current) busy.current = false })
  }

  function close() {
    generation.current++
    busy.current = false
    setAttempt(null)
  }

  return { attempt, issue, close }
}

export function PairingContent({ attempt, retry, close, complete, refresh, expireSession }: {
  attempt: Attempt
  retry: () => void
  close: () => void
  complete: () => void
  refresh: () => void
  expireSession: () => void
}) {
  const { display, previousPairingId, link, error, pending } = attempt
  const [now, setNow] = useState(Date.now)
  const [confirmation, setConfirmation] = useState<string>()
  const [pollFailed, setPollFailed] = useState(false)
  const confirmed = Boolean(link && confirmation === link.pairingUrl)
  const expires = link ? Date.parse(link.expiresAt) : 0
  const expired = Boolean(link && !confirmed && now >= expires)

  useEffect(() => {
    setNow(Date.now())
    setPollFailed(false)
  }, [link])

  useEffect(() => {
    if (!link || confirmed || expired) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [link, confirmed, expired])

  useEffect(() => {
    if (!link || confirmed || expired) return
    const controller = new AbortController()
    let timer: number | undefined
    async function poll(currentLink: PairLink) {
      try {
        const pairing = await activePairing(display.id, controller.signal)
        if (controller.signal.aborted) return
        setPollFailed(false)
        if (pairing && pairing.id !== previousPairingId) {
          setConfirmation(currentLink.pairingUrl)
          return
        }
      } catch (error) {
        if (controller.signal.aborted) return
        if (signedOut(error)) {
          expireSession()
          return
        }
        setPollFailed(true)
      }
      timer = window.setTimeout(() => void poll(currentLink), 2500)
    }
    void poll(link)
    return () => { controller.abort(); window.clearTimeout(timer) }
  }, [confirmed, display.id, expireSession, expired, link, previousPairingId])

  useEffect(() => { if (confirmed) refresh() }, [confirmed, refresh])

  const canUseLink = Boolean(link && !expired && !confirmed)
  const canShare = typeof navigator.share === 'function'

  async function share() {
    if (!link) return
    try {
      await navigator.share({ title: `Pair ${display.name}`, url: link.pairingUrl })
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        const input = document.querySelector<HTMLInputElement>('[data-slot="dialog-content"] input[readonly]')
        input?.focus()
        input?.select()
      }
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="line-clamp-2">{previousPairingId ? `Pair a replacement for ${display.name}` : `Pair ${display.name}`}</DialogTitle>
        <DialogDescription>{previousPairingId ? 'The current browser stays paired until a replacement confirms.' : <>
          <span className="max-md:hidden">Open this link on the display’s browser, then confirm pairing there.</span>
          <span className="md:hidden">Open this link on the display’s browser, or scan the code with it.</span>
        </>}</DialogDescription>
      </DialogHeader>
      {pending && <div role="status" className="flex items-center gap-4"><Skeleton className="size-24 shrink-0" /><span className="text-text-secondary">Creating pairing link…</span></div>}
      {Boolean(error) && <Alert variant="destructive"><AlertTitle>Pairing link couldn’t be created</AlertTitle><AlertDescription>{requestMessage(error, 'Check the server connection, then create another link for this display.')}</AlertDescription></Alert>}
      {link && <div className="grid min-w-0 gap-4 md:grid-cols-[10rem_minmax(0,1fr)]">
        <div className="mx-auto h-fit rounded-panel bg-surface-panel" data-theme="light" hidden={!canUseLink}>
          <QRCodeSVG
            value={link.pairingUrl} size={160} marginSize={4} level="M" title="Pairing QR code"
            fgColor="var(--haku-text-primary)" bgColor="var(--haku-surface-panel)" className="rounded-panel"
          />
        </div>
        <div className={canUseLink ? 'min-w-0 space-y-2' : 'min-w-0 space-y-2 md:col-span-2'}>
          <CopyField label="Pairing link" value={link.pairingUrl} disabled={!canUseLink} />
          <p className="text-studio-caption text-text-secondary">Works once. Expires at <time dateTime={link.expiresAt}>{new Date(expires).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</time>.</p>
          <Alert variant={confirmed ? 'success' : expired || pollFailed ? 'warning' : 'info'} role="status">
            <HugeiconsIcon icon={InformationCircleIcon} aria-hidden="true" />
            <AlertTitle>{confirmed ? 'Display paired' : expired ? 'Pairing link expired' : pollFailed ? 'Pairing status unavailable' : 'Waiting for the display to confirm.'}</AlertTitle>
            <AlertDescription>{confirmed ? 'The browser can now open this display.' : expired ? 'Create a new link and open it on the display.' : pollFailed ? 'Studio will try again while the link is valid.' : 'This updates when the browser confirms pairing.'}</AlertDescription>
          </Alert>
        </div>
      </div>}
      <DialogFooter className="max-md:grid max-md:grid-cols-1">
        {pending && <Button variant="secondary" onClick={close}>Close pairing</Button>}
        {(expired || Boolean(error)) && <Button variant="secondary" onClick={retry}>Create new link</Button>}
        {link && canUseLink && <>
          <Button variant="secondary" render={<a href={link.pairingUrl} target="_blank" rel="noopener noreferrer" />} nativeButton={false} className={canShare ? 'max-md:hidden' : 'max-md:h-10'}>Open pairing link</Button>
          {canShare && <Button className="h-10 md:hidden" onClick={() => void share()}>Share link</Button>}
        </>}
        {!pending && <Button onClick={complete} className={canUseLink && canShare ? 'max-md:h-10 max-md:border-border-default max-md:bg-surface-raised max-md:text-text-primary max-md:hover:bg-surface-overlay' : 'max-md:h-10'}>{previousPairingId ? 'Close pairing' : 'View display details'}</Button>}
      </DialogFooter>
    </>
  )
}
