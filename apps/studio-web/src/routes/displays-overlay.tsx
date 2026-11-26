import { ArrowDown01Icon, ArrowUpRight01Icon, Copy01Icon, InformationCircleIcon as InfoIcon } from "@hugeicons/core-free-icons"
import { StudioIcon } from "@/components/haku/icon"
import { useEffect, useId, useRef, useState, type FormEvent } from "react"
import { CopyField, copyFieldValue } from "@/components/haku/copy-field"
import { QrCode } from "@/components/haku/qr-code"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { StatusBadge } from "@/shell/status-badge"
import { fixturePairingUrl, type DisplayFixture } from "./displays-fixture-data"

export type DisplayOverlay =
  | { kind: "new"; onCreate: (name: string) => void }
  | { kind: "pair"; display: DisplayFixture }

export function PairingStatus({ display }: { display: DisplayFixture }) {
  return <StatusBadge tone={display.paired ? "positive" : "neutral"}>{display.paired ? "Paired" : "Unpaired"}</StatusBadge>
}

export function DisplaysOverlay({ overlay, phone, open, onOpenChange, onDismissed, finalFocus }: {
  overlay: DisplayOverlay
  phone: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  onDismissed: () => void
  finalFocus: () => HTMLElement | null
}) {
  const [name, setName] = useState("")
  const [feedback, setFeedback] = useState("")
  const formId = useId()
  const nameInput = useRef<HTMLInputElement>(null)
  const pairingInput = useRef<HTMLInputElement>(null)
  const heading = useRef<HTMLSpanElement>(null)
  const pairing = overlay.kind === "pair"
  const url = pairing ? fixturePairingUrl(overlay.display) : ""

  // Creation advances in the same popup, so Base UI's initial focus runs only on entry.
  useEffect(() => {
    if (pairing && open) heading.current?.focus()
  }, [pairing, open])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (overlay.kind === "new" && name.trim()) overlay.onCreate(name.trim())
  }

  async function copyLink() {
    const copied = await copyFieldValue(url, pairingInput)
    setFeedback(copied ? "Pairing link copied." : "Pairing link selected. Press ⌘C or Ctrl+C to copy it.")
  }

  async function shareLink() {
    if (navigator.share) {
      try {
        await navigator.share({ title: "Pair display", url })
        return
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return
      }
    }
    await copyLink()
  }

  let title, description, content, footer
  if (overlay.kind === "new") {
    title = "New display"
    description = "Name the screen. You can pair a browser next."
    content = (
      <form id={formId} onSubmit={submit}>
        <Field>
          <FieldLabel>Display name</FieldLabel>
          <Input ref={nameInput} name="displayName" type="text" value={name} onChange={event => setName(event.target.value)} placeholder="Desk clock" required />
          <FieldDescription>Shown in Studio. Renaming never changes the launch address.</FieldDescription>
        </Field>
      </form>
    )
    footer = <>
      <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
      <Button type="submit" variant="jade" form={formId} disabled={!name.trim()}>Create display</Button>
    </>
  } else {
    title = `Pair ${overlay.display.name}`
    description = phone
      ? "Open this link on the display’s browser, or scan the code with it."
      : "Open this link on the display’s browser, then confirm pairing there."
    content = (
      <div className="grid justify-items-center gap-4 md:grid-cols-[auto_minmax(0,1fr)] md:items-start md:gap-5">
        <QrCode value={url} label="QR code for the pairing link" />
        <div className="grid w-full min-w-0 gap-2">
          <span aria-hidden className="hidden text-sm font-medium md:block">Pairing link</span>
          <CopyField value={url} label="Pairing link" input={pairingInput} onCopy={copyLink} />
          <p className="text-sm text-muted-foreground">
            Works once. Expires at 14:32.<span className="md:hidden"> Waiting for the display to confirm…</span>
          </p>
          <Alert variant="info" role="status" className="hidden md:grid">
            <StudioIcon icon={InfoIcon} aria-hidden />
            <AlertTitle>Waiting for the display to confirm.</AlertTitle>
            <AlertDescription>This updates when the browser confirms pairing.</AlertDescription>
          </Alert>
          <p role="status" className={feedback ? "text-sm text-muted-foreground" : "sr-only"}>{feedback}</p>
        </div>
      </div>
    )
    const done = <Button type="button" variant={phone ? "outline" : "jade"} onClick={() => onOpenChange(false)}>Done</Button>
    const nativeShare = typeof navigator.share === "function"
    footer = phone
      ? <><Button type="button" variant="jade" onClick={shareLink}>
        {!nativeShare && <StudioIcon icon={Copy01Icon} />}Share link{nativeShare && <StudioIcon icon={ArrowDown01Icon} />}
      </Button>{done}</>
      : <><Button variant="outline" render={<a href={url} target="_blank" rel="noreferrer" />}>
        Open pairing link<StudioIcon icon={ArrowUpRight01Icon} />
      </Button>{done}</>
  }

  return (
    <ResponsiveOverlay
      phone={phone}
      open={open}
      onOpenChange={onOpenChange}
      onOpenChangeComplete={next => { if (!next) onDismissed() }}
      title={<span className="block outline-none" tabIndex={-1} ref={heading}>{title}</span>}
      description={description}
      initialFocus={overlay.kind === "new" && !phone ? nameInput : heading}
      finalFocus={finalFocus}
      pairing={pairing}
      footer={footer}
    >
      {content}
    </ResponsiveOverlay>
  )
}
