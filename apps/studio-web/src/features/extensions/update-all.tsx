import { AlertCircleIcon, CheckmarkCircle02Icon } from "@hugeicons/core-free-icons"
import { useRef, useState } from "react"
import { Link } from "react-router"
import { gitHubLimit, problemMessage } from "@/api/errors"
import { StudioIcon } from "@/components/haku/icon"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { useMediaQuery } from "@/shell/use-media-query"
import { useGitHubAccount, useUpdateAll, useUpdateAllChecks, type InstalledExtension, type UpdateAllCheck } from "./data"
import { ExtensionIcon } from "./extension-icon"
import { gitHubAccountLink } from "./github-account"

type Result = "updating" | "updated" | { error: unknown }

/** What the Owner should look at first, known before the update is checked. */
const lookFirst = ({ update }: InstalledExtension) => {
  switch (update.candidate!.waiting) {
    case "permissions": return "Asks for more access"
    case "settings": return "Changes settings"
    case "releaseChanged": return "Release changed on GitHub"
    case "refused": return "Couldn’t install"
    default: return null
  }
}

const leftNotes = { permissions: "Asks for more access", widgets: "Removes something from a display", gone: "No longer offered" }
const extensions = (count: number) => `${count} ${count === 1 ? "extension" : "extensions"}`

/** Updates everything that needs nothing decided. The rest stays on the page, each with its own Update button. */
export function UpdateAllButton({ waiting, onDone }: { waiting: InstalledExtension[]; onDone: (message: string) => void }) {
  // The list as it was when the dialog opened: extensions leave the page as they're updated.
  const [shown, setShown] = useState<InstalledExtension[] | null>(null)
  const [open, setOpen] = useState(false)
  // Opening again while the dialog still closes starts a new one.
  const [round, setRound] = useState(0)
  const trigger = useRef<HTMLButtonElement>(null)
  if (waiting.length < 2 && !shown) return null
  return <>
    <Button ref={trigger} variant="jade" disabled={waiting.length < 2} onClick={() => { setShown(waiting); setRound(round + 1); setOpen(true) }}>Update all</Button>
    {shown && <UpdateAllDialog key={round} waiting={shown} open={open} onOpenChange={setOpen} finalFocus={() => trigger.current}
      onDismissed={() => setShown(null)} onDone={message => { setOpen(false); onDone(message) }} />}
  </>
}

function UpdateAllDialog({ waiting, open, onOpenChange, finalFocus, onDismissed, onDone }: {
  waiting: InstalledExtension[]
  open: boolean
  onOpenChange: (open: boolean) => void
  finalFocus: () => HTMLButtonElement | null
  onDismissed: () => void
  onDone: (message: string) => void
}) {
  const phone = useMediaQuery("(width < 768px)")
  const askable = waiting.filter(item => !lookFirst(item))
  const checks = useUpdateAllChecks(askable)
  const [results, setResults] = useState<Record<string, Result>>({})
  const all = useUpdateAll()
  const checkOf = (item: InstalledExtension) => checks[askable.indexOf(item)]
  const checking = checks.some(check => !check)
  const ready = askable.flatMap(extension => {
    const check = checkOf(extension)
    return check && "preview" in check ? [{ extension, preview: check.preview }] : []
  })

  const limit = waiting.map(item => gitHubLimit(errorOf(checkOf(item), results[item.id]))).find(Boolean)

  function confirm() {
    all.mutate({ updates: ready, onResult: (id, result) => setResults(now => ({ ...now, [id]: result })) }, {
      // A failure stays on screen with its reason.
      onSuccess: failed => { if (!failed) onDone(`${extensions(ready.length)} updated.`) },
    })
  }

  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={next => { if (!all.isPending) onOpenChange(next) }}
    onOpenChangeComplete={next => { if (!next) onDismissed() }} finalFocus={finalFocus}
    title="Update all extensions?" description="You can roll each one back at any time."
    footer={all.isSuccess ? <Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button> : <>
      <Button variant="ghost" disabled={all.isPending} onClick={() => onOpenChange(false)}>Cancel</Button>
      <Button variant="jade" loading={checking || all.isPending} disabled={!ready.length} onClick={confirm}>Update {extensions(ready.length)}</Button>
    </>}>
    {limit && <GitHubLimit {...limit} busy={all.isPending} />}
    <ul className="divide-y divide-haku-divider-subtle border-y border-haku-divider-subtle">
      {waiting.map(item => <li key={item.id} className="flex min-h-14 items-center gap-3 py-2">
        <ExtensionIcon manifest={item.manifest} size={28} />
        <span className="min-w-0 flex-1 text-sm">
          <span className="block truncate">{item.manifest.title}</span>
          <span className="block font-mono text-xs text-haku-secondary tabular-nums">{item.activeVersion} → {item.update.candidate!.version}</span>
        </span>
        <State left={lookFirst(item)} check={checkOf(item)} result={results[item.id]} />
      </li>)}
    </ul>
  </ResponsiveOverlay>
}

const errorOf = (check: UpdateAllCheck | undefined, result: Result | undefined) =>
  typeof result === "object" ? result.error : check && "error" in check ? check.error : undefined

/** GitHub's limit stops every update left, so it's said once, with the way to raise it when no account is connected. */
function GitHubLimit({ time, connected, busy }: { time?: string; connected: boolean; busy: boolean }) {
  const github = useGitHubAccount()
  return <Alert variant="warning" className="mb-4"><StudioIcon icon={AlertCircleIcon} aria-hidden />
    <AlertTitle>GitHub’s limit is reached</AlertTitle>
    <AlertDescription>Try again {time ? `after ${time}` : "later"}.</AlertDescription>
    {!connected && !busy && github.data?.configured && !github.data.account && <AlertAction>
      <Button size="sm" variant="outline" render={<Link to={gitHubAccountLink} />}>Connect GitHub</Button>
    </AlertAction>}
  </Alert>
}

/** Where one extension stands: checking, left for the Owner, updating, updated or failed. Nothing when it's ready. */
function State({ left, check, result }: { left: string | null; check: UpdateAllCheck | undefined; result: Result | undefined }) {
  if (result === "updating" || (!left && !check)) return <Spinner aria-label={result ? "Updating" : "Checking"} className="size-4 text-haku-secondary" />
  if (result === "updated") return <StudioIcon icon={CheckmarkCircle02Icon} aria-label="Updated" className="size-5 text-haku-positive" />
  const error = errorOf(check, result)
  if (gitHubLimit(error)) return <span className="text-end text-xs text-destructive-foreground">Not updated</span>
  if (error) return <span role="alert" className="max-w-[55%] text-end text-xs text-destructive-foreground">{problemMessage(error as Error)}</span>
  const note = left ?? (check && "left" in check ? leftNotes[check.left] : null)
  return note && <span className="max-w-[55%] text-end text-xs text-haku-secondary">Skipped: {note.charAt(0).toLowerCase() + note.slice(1)}</span>
}
