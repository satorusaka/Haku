import { UserGroupIcon } from "@hugeicons/core-free-icons"
import { useEffect, useRef, useState, type RefObject } from "react"
import { problemMessage } from "@/api/errors"
import { StudioIcon } from "@/components/haku/icon"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { useMediaQuery } from "@/shell/use-media-query"
import { useSetCommunity } from "./data"

/** What the Owner should know before community extensions show up (HAK-763). */
function TurnOnCommunity({ open, onOpenChange, trigger }: { open: boolean; onOpenChange: (open: boolean) => void; trigger: RefObject<HTMLElement | null> }) {
  const phone = useMediaQuery("(width < 768px)")
  const turn = useSetCommunity()
  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={next => { if (!turn.isPending) onOpenChange(next) }}
    onOpenChangeComplete={next => { if (!next) turn.reset() }} finalFocus={() => trigger.current}
    title="Turn on community extensions?" footer={<>
      <Button variant="ghost" disabled={turn.isPending} onClick={() => onOpenChange(false)}>Cancel</Button>
      <Button variant="jade" loading={turn.isPending} onClick={() => turn.mutate(true, { onSuccess: () => onOpenChange(false) })}>Turn on</Button>
    </>}>
    <div className="space-y-3 text-sm text-haku-secondary">
      <p>People outside Haku make and support these. Haku checks each release automatically but doesn’t test it.</p>
      <p>Like every extension, they run in a sandbox and reach only what they list.</p>
      {turn.isError && <Alert variant="error" role="alert">{problemMessage(turn.error)}</Alert>}
    </div>
  </ResponsiveOverlay>
}

/** Discover's offer of the community catalog, until the Owner turns it on or hides it. */
export function CommunityOffer() {
  const [asking, setAsking] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const hide = useSetCommunity()
  return <section aria-labelledby="community-offer" className="mt-5 rounded-2xl border border-haku-divider bg-haku-raised p-4">
    <div className="flex flex-wrap items-center gap-4">
      <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-[11px] border border-haku-divider bg-background"><StudioIcon icon={UserGroupIcon} size={22} /></span>
      <div className="min-w-0 flex-1 basis-48">
        <h2 id="community-offer" className="text-lg leading-6 font-medium">Community extensions</h2>
        <p className="mt-1 text-sm leading-5 text-haku-secondary">Made and supported by other people.</p>
      </div>
      <div className="flex gap-2">
        <Button variant="ghost" loading={hide.isPending} onClick={() => hide.mutate(false)}>Hide</Button>
        <Button ref={trigger} variant="jade" onClick={() => setAsking(true)}>Turn on</Button>
      </div>
    </div>
    {hide.isError && <Alert variant="error" role="alert" className="mt-4">{problemMessage(hide.error)}</Alert>}
    <TurnOnCommunity open={asking} onOpenChange={setAsking} trigger={trigger} />
  </section>
}

/** Sources' switch: on asks first, off applies at once and leaves installed extensions alone. */
export function CommunitySwitch({ enabled }: { enabled: boolean }) {
  const [asking, setAsking] = useState(false)
  const trigger = useRef<HTMLElement>(null)
  const turn = useSetCommunity()
  return <>
    <Switch ref={trigger} aria-label="Community catalog" checked={enabled && !turn.isPending} disabled={turn.isPending}
      onCheckedChange={next => next ? setAsking(true) : turn.mutate(false)} />
    {turn.isError && <Alert variant="error" role="alert" className="w-full">{problemMessage(turn.error)}</Alert>}
    <TurnOnCommunity open={asking} onOpenChange={setAsking} trigger={trigger} />
  </>
}

/** Fills the box it's in, and says when that comes near the screen. */
export function WhenSeen({ onSeen }: { onSeen: () => void }) {
  const ref = useRef<HTMLSpanElement>(null)
  const seen = useRef(onSeen)
  useEffect(() => { seen.current = onSeen })
  useEffect(() => {
    const observer = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) seen.current() }, { rootMargin: "400px" })
    observer.observe(ref.current!)
    return () => observer.disconnect()
  }, [])
  return <span ref={ref} aria-hidden className="pointer-events-none absolute inset-0" />
}
