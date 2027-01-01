import { AlertCircleIcon, ArrowUpRight01Icon, Copy01Icon, GithubIcon, ReloadIcon } from "@hugeicons/core-free-icons"
import { extensionsV1 } from "@haku/browser/v1"
import { useQueryClient } from "@tanstack/react-query"
import { useEffect, useRef, useState } from "react"
import { useLocation } from "react-router"
import { problemMessage } from "@/api/errors"
import { copyText } from "@/components/haku/copy-field"
import { StudioIcon } from "@/components/haku/icon"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { useMediaQuery } from "@/shell/use-media-query"
import { cn } from "@/lib/utils"
import { extensionKeys, useDisconnectGitHub, useGitHubAccount } from "./data"
import { inset } from "./updates"

/** Where an Owner revokes Haku's access on GitHub's side; disconnecting here only makes Haku forget the token. */
const githubApplications = "https://github.com/settings/applications"

/** Opens Sources at the account's section, which can be below a long list of extensions. */
export const gitHubAccountLink = "/extensions/sources#github-account"

/**
 * Optional "Connect GitHub" (HAK-375): Haku reads public repositories without an account, which GitHub limits to 60
 * checks an hour for the whole network. A connected account raises that. Hidden when this server has no GitHub client.
 * `settled` says the lists above are in, so a link to this section can scroll to it.
 */
export function GitHubAccount({ settled }: { settled: boolean }) {
  const { hash } = useLocation()
  const section = useRef<HTMLElement>(null)
  const query = useGitHubAccount()
  const disconnect = useDisconnectGitHub()
  const [connecting, setConnecting] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const configured = Boolean(query.data?.configured)
  useEffect(() => {
    if (configured && settled && hash === "#github-account") section.current?.scrollIntoView({ block: "center" })
  }, [configured, settled, hash])
  if (!query.data?.configured) return null
  const { account, rejected } = query.data

  const connectButton = (label: string, variant: "outline" | "jade" = "outline") =>
    <Button ref={trigger} variant={variant} onClick={() => setConnecting(true)}><StudioIcon icon={GithubIcon} />{label}</Button>

  return <section ref={section} aria-labelledby="github-account" className={cn("grid gap-3 border-b border-haku-divider-subtle py-5", inset)}>
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
      <div className="grid min-w-0 flex-1 basis-64 gap-1">
        <h2 id="github-account" className="text-sm font-medium">GitHub account</h2>
        <p className="text-sm text-haku-secondary">
          {account
            ? <>Connected as <span className="font-medium text-haku-primary">@{account.login}</span></>
            : "Optional. Raises GitHub’s limit of 60 checks an hour."}
        </p>
      </div>
      {account
        ? <div className="flex gap-2">
          <Button variant="ghost" render={<a href={githubApplications} target="_blank" rel="noreferrer" />}>
            Manage on GitHub<StudioIcon icon={ArrowUpRight01Icon} />
          </Button>
          <Button variant="outline" loading={disconnect.isPending} onClick={() => disconnect.mutate()}>Disconnect</Button>
        </div>
        : connectButton(rejected ? "Reconnect GitHub" : "Connect GitHub")}
    </div>
    {rejected && !account && <Alert variant="warning"><StudioIcon icon={AlertCircleIcon} aria-hidden />
      <AlertTitle>GitHub stopped accepting Haku’s sign-in</AlertTitle>
      <AlertDescription>Haku is checking GitHub without an account again. Reconnect to raise the limit.</AlertDescription>
    </Alert>}
    {disconnect.isError && <Alert variant="error" role="alert">{problemMessage(disconnect.error)}</Alert>}
    <ConnectGitHub open={connecting} onOpenChange={setConnecting} finalFocus={() => trigger.current} />
  </section>
}

type Attempt =
  | { kind: "starting" }
  | { kind: "waiting"; flowId: string; userCode: string; verificationUri: string; expiresAt: number; interval: number }
  | { kind: "connected"; login: string }
  | { kind: "ended"; reason: "expired" | "denied" }
  | { kind: "error"; error: unknown }

/** The device sign-in: Haku shows GitHub's code, the Owner enters it on github.com, and Studio asks until it's approved. */
function ConnectGitHub({ open, onOpenChange, finalFocus }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  finalFocus: () => HTMLButtonElement | null
}) {
  const phone = useMediaQuery("(width < 768px)")
  const client = useQueryClient()
  const [attempt, setAttempt] = useState<Attempt>({ kind: "starting" })
  const [copied, setCopied] = useState<string>()
  const run = useRef(0)

  async function start() {
    const current = ++run.current
    setAttempt({ kind: "starting" })
    setCopied(undefined)
    try {
      const flow = await extensionsV1.connectGitHub()
      if (current === run.current) setAttempt({ kind: "waiting", ...flow, expiresAt: Date.parse(flow.expiresAt) })
    } catch (error) {
      if (current === run.current) setAttempt({ kind: "error", error })
    }
  }

  useEffect(() => {
    if (open) void start()
    else run.current++
    // Each opening asks GitHub for a new code; closing stops the attempt.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const waiting = attempt.kind === "waiting" ? attempt : undefined
  useEffect(() => {
    if (!waiting) return
    const current = run.current
    let interval = waiting.interval
    let timer: ReturnType<typeof setTimeout>
    const controller = new AbortController()
    async function poll() {
      try {
        const status = await extensionsV1.pollGitHub(waiting!.flowId, controller.signal)
        if (current !== run.current) return
        if (status.status === "pending") {
          interval = status.interval
          timer = setTimeout(() => void poll(), interval * 1000)
        } else if (status.status === "connected") {
          setAttempt({ kind: "connected", login: status.account.login })
          void client.invalidateQueries({ queryKey: extensionKeys.github })
        } else setAttempt({ kind: "ended", reason: status.status })
      } catch (error) {
        if (current === run.current && !controller.signal.aborted) setAttempt({ kind: "error", error })
      }
    }
    timer = setTimeout(() => void poll(), interval * 1000)
    return () => { clearTimeout(timer); controller.abort() }
  }, [waiting, client])

  async function copy(code: string) {
    setCopied(await copyText(code) ? "Code copied." : "Select the code and copy it.")
  }

  const close = <Button variant={attempt.kind === "connected" ? "jade" : "ghost"} onClick={() => onOpenChange(false)}>
    {attempt.kind === "connected" ? "Done" : "Cancel"}
  </Button>
  const footer = waiting
    ? <>{close}<Button variant="jade" render={<a href={waiting.verificationUri} target="_blank" rel="noreferrer" />}>
      Open GitHub<StudioIcon icon={ArrowUpRight01Icon} />
    </Button></>
    : attempt.kind === "ended" || attempt.kind === "error"
      ? <>{close}<Button variant="jade" onClick={() => void start()}><StudioIcon icon={ReloadIcon} />Try again</Button></>
      : close

  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={onOpenChange} finalFocus={finalFocus}
    onOpenChangeComplete={next => { if (!next) setAttempt({ kind: "starting" }) }}
    title="Connect GitHub"
    description={attempt.kind === "connected"
      ? undefined
      : "Enter this code on GitHub. Haku asks for no permissions."}
    footer={footer}>
    {attempt.kind === "starting" && <p role="status" className="flex items-center gap-2"><Spinner />Asking GitHub for a code…</p>}
    {waiting && <div className="grid gap-4">
      <div className="flex items-center justify-center gap-2 rounded-lg border border-haku-divider-subtle py-5">
        <output aria-label="GitHub code" className="font-mono text-2xl tracking-[0.2em] select-all">{waiting.userCode}</output>
        <Button variant="ghost" size="icon" aria-label="Copy code" onClick={() => void copy(waiting.userCode)}><StudioIcon icon={Copy01Icon} /></Button>
      </div>
      <p className="text-sm text-haku-secondary">
        Open <span className="font-medium text-haku-primary">{waiting.verificationUri.replace(/^https:\/\//, "")}</span>, enter the code and approve Haku.
        The code works for {Math.max(1, Math.round((waiting.expiresAt - Date.now()) / 60000))} minutes.
      </p>
      <p role="status" className="flex items-center gap-2 text-sm"><Spinner />{copied ?? "Waiting for you to approve on GitHub…"}</p>
    </div>}
    {attempt.kind === "connected" && <p role="status">Connected as <span className="font-medium">@{attempt.login}</span>.</p>}
    {attempt.kind === "ended" && <Alert variant="warning"><StudioIcon icon={AlertCircleIcon} aria-hidden />
      <AlertTitle>{attempt.reason === "denied" ? "GitHub sign-in was cancelled" : "The code expired"}</AlertTitle>
      <AlertDescription>Try again for a new code.</AlertDescription>
    </Alert>}
    {attempt.kind === "error" && <Alert variant="error"><StudioIcon icon={AlertCircleIcon} aria-hidden />
      <AlertTitle>{problemMessage(attempt.error)}</AlertTitle>
    </Alert>}
  </ResponsiveOverlay>
}
