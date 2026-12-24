import { Alert02Icon, AlertCircleIcon, ComputerIcon, Delete02Icon } from "@hugeicons/core-free-icons"
import { RequestError } from "@haku/browser"
import { displayRequestCodeLength, extensionComputerCodeSchema, normalizeDisplayRequestCode } from "@haku/contracts"
import { useId, useRef, useState, type FormEvent, type RefObject } from "react"
import { problemMessage } from "@/api/errors"
import { StudioIcon } from "@/components/haku/icon"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { Alert, AlertAction, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { OTPField, OTPFieldInput, OTPFieldSeparator } from "@/components/ui/otp-field"
import { ago } from "@/features/displays/screen-labels"
import { cn } from "@/lib/utils"
import { useMediaQuery } from "@/shell/use-media-query"
import {
  useApproveComputer, useComputerBuild, useComputerByCode, useComputers, useInstallTestBuild, useRemoveComputer,
  type ExtensionComputer, type InstalledExtension, type TestBuildCheck,
} from "./data"
import { ExtensionIcon } from "./extension-icon"
import { NewAccess } from "./lifecycle"
import { fileProblem, Refused, TestBuildDialog } from "./test-build"
import { inset, Status } from "./updates"

const lastUsed = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" })
type Done = (message: string) => void

/** The computers that may send test builds with `haku dev --server` (HAK-621), under Developer mode. */
export function Computers({ onDone }: { onDone: Done }) {
  const computers = useComputers()
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  return <section aria-label="Computers" className="mt-4">
    <div className="flex min-h-12 flex-wrap items-center gap-x-4 gap-y-3 border-b border-haku-divider-subtle pb-3">
      <div className="min-w-0 flex-1 basis-52">
        <h3 className="text-sm font-medium">Computers</h3>
        <p className="mt-1 text-sm text-haku-secondary">Send every save to your displays.</p>
      </div>
      <Button ref={trigger} variant="outline" onClick={() => { onDone(""); setOpen(true) }}><StudioIcon icon={ComputerIcon} />Connect computer</Button>
    </div>
    {computers.isError && <Alert variant="error" role="alert" className="mt-3">{problemMessage(computers.error)}</Alert>}
    {Boolean(computers.data?.length) && <ul aria-label="Computers" className="divide-y divide-haku-divider-subtle">
      {computers.data!.map(computer => <Computer key={computer.id} computer={computer} onDone={onDone} />)}
    </ul>}
    <ConnectComputer open={open} onOpenChange={setOpen} trigger={trigger} onDone={onDone} />
  </section>
}

function Computer({ computer, onDone }: { computer: ExtensionComputer; onDone: Done }) {
  const remove = useRemoveComputer()
  return <li className="py-2.5">
    <div className="flex min-h-11 items-center gap-3">
      <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-lg border border-haku-divider bg-haku-raised text-haku-secondary"><StudioIcon icon={ComputerIcon} strokeWidth={1.5} className="size-4" /></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm">{computer.name}</span>
        <span className="block truncate text-xs text-haku-secondary">{computer.extension.title}</span>
      </span>
      {computer.waiting ? <ReviewBuild computer={computer} onDone={onDone} />
        : computer.live ? <Status tone="positive">Live</Status>
          : <span className="text-xs text-haku-secondary">Last used {lastUsed.format(new Date(computer.lastUsedAt))}</span>}
      <Button variant="ghost" size="icon" className="-me-2" aria-label={`Remove ${computer.name}, ${computer.extension.title}`} loading={remove.isPending}
        onClick={() => void remove.mutateAsync(computer.id).then(() => onDone(`${computer.name} was removed.`), () => {})}><StudioIcon icon={Delete02Icon} /></Button>
    </div>
    {remove.isError && <Alert variant="error" role="alert" className="mt-2">{problemMessage(remove.error)}</Alert>}
  </li>
}

function ConnectComputer({ open, onOpenChange, trigger, onDone }: {
  open: boolean; onOpenChange: (open: boolean) => void; trigger: RefObject<HTMLButtonElement | null>; onDone: Done
}) {
  const phone = useMediaQuery("(width < 768px)")
  const formId = useId()
  const [code, setCode] = useState("")
  const complete = extensionComputerCodeSchema.safeParse(code).success
  const found = useComputerByCode(code, open && complete)
  const approve = useApproveComputer()
  const match = complete && !approve.isSuccess ? found.data : undefined
  const missing = [found.error, approve.error].some(error => error instanceof RequestError && error.status === 404)
  const wrong = missing || code.length === displayRequestCodeLength && !complete
  const error = missing ? null : approve.error ?? (complete ? found.error : null)

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!match || approve.isPending) return
    approve.mutate(code, { onSuccess: () => { onDone(`${match.name} is connected.`); onOpenChange(false) } })
  }

  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={next => { if (!approve.isPending) onOpenChange(next) }}
    onOpenChangeComplete={next => { if (!next) { setCode(""); approve.reset() } }} finalFocus={() => trigger.current}
    title="Connect a computer" footer={<>
      <Button variant="ghost" disabled={approve.isPending} onClick={() => onOpenChange(false)}>Cancel</Button>
      <Button variant="jade" type="submit" form={formId} disabled={!match} loading={approve.isPending}>Connect</Button>
    </>}>
    <form id={formId} className="grid gap-5" onSubmit={submit} noValidate>
      {error && <Alert variant="error" role="alert">{problemMessage(error)}</Alert>}
      <Field invalid={wrong}>
        <FieldLabel>Code in the terminal</FieldLabel>
        <OTPField length={displayRequestCodeLength} size="lg" validationType="alphanumeric" className="font-mono" normalizeValue={normalizeDisplayRequestCode}
          value={code} aria-label="Code in the terminal" onValueChange={value => { setCode(normalizeDisplayRequestCode(value)); approve.reset() }}>
          {[0, 1, 2].map(index => <OTPFieldInput key={index} aria-invalid={wrong || undefined} className="font-mono uppercase" />)}
          <OTPFieldSeparator />
          {[3, 4, 5].map(index => <OTPFieldInput key={index} aria-invalid={wrong || undefined} className="font-mono uppercase" />)}
        </OTPField>
        {wrong ? <FieldDescription role="alert" className="text-destructive-foreground">No terminal shows this code.</FieldDescription>
          : complete && found.isFetching && !match ? <FieldDescription role="status">Looking…</FieldDescription>
            : !match && <FieldDescription>Run <span className="font-mono wrap-anywhere text-haku-primary">npx haku dev --server {window.location.origin}</span> to get one.</FieldDescription>}
      </Field>
      {match && <>
        <div className="flex items-center gap-3 rounded-lg border border-haku-divider bg-haku-raised px-3 py-2.5">
          <span aria-hidden className="grid size-9 shrink-0 place-items-center rounded-md border border-haku-divider text-haku-secondary"><StudioIcon icon={ComputerIcon} strokeWidth={1.5} /></span>
          <div className="grid min-w-0 gap-0.5">
            <span className="truncate text-[13px]">{match.name}</span>
            <span className="truncate font-mono text-[11px] tracking-[0.04em] text-haku-tertiary">{match.os} · {match.address} · {ago(match.createdAt)}</span>
          </div>
        </div>
        <dl className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-y-2.5 text-sm">
          <dt className="text-haku-secondary">Extension</dt><dd className="wrap-anywhere">{match.extension.title}<span className="block text-xs text-haku-secondary">{match.extension.repository}</span></dd>
          <dt className="text-haku-secondary">Can</dt><dd>Install test builds and read this extension’s log</dd>
          <dt className="text-haku-secondary">Can’t</dt><dd>Allow new access or see your keys</dd>
        </dl>
      </>}
    </form>
  </ResponsiveOverlay>
}

/** "Review" for a build that waits: installs the first one, or allows what a later one adds. */
function ReviewBuild({ computer, onDone }: { computer: ExtensionComputer; onDone: Done }) {
  const trigger = useRef<HTMLButtonElement>(null)
  const [asked, setAsked] = useState(false)
  const build = useComputerBuild(computer.id, asked)
  const done = (message: string) => { setAsked(false); onDone(message) }
  const dialog = { open: asked, onOpenChange: setAsked, trigger }
  return <>
    <Button ref={trigger} size="sm" variant="outline" aria-label={`Review the build from ${computer.name}`} loading={asked && build.isPending} onClick={() => setAsked(true)}>Review</Button>
    {build.data ? computer.waiting?.first ? <TestBuildDialog source={computer} check={build.data} {...dialog} onDone={done} />
      : <AllowAccess computer={computer} check={build.data} {...dialog} onDone={done} />
      : build.error && <Refused name={`${computer.extension.title}, from ${computer.name}`} error={build.error} {...dialog} />}
  </>
}

function AllowAccess({ computer, check, open, onOpenChange, trigger, onDone }: {
  computer: ExtensionComputer; check: TestBuildCheck; open: boolean; onOpenChange: (open: boolean) => void; trigger: RefObject<HTMLButtonElement | null>; onDone: Done
}) {
  const phone = useMediaQuery("(width < 768px)")
  const install = useInstallTestBuild()
  const { title, version } = check.manifest
  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={next => { if (!install.isPending) onOpenChange(next) }}
    onOpenChangeComplete={next => { if (!next) install.reset() }} finalFocus={() => trigger.current}
    icon={<ExtensionIcon manifest={check.manifest} src={check.icon} />} title="Allow new access?" description={`${title}, from ${computer.name}`}
    footer={<>
      <Button variant="ghost" disabled={install.isPending} onClick={() => onOpenChange(false)}>Not now</Button>
      <Button variant="jade" loading={install.isPending} onClick={() => void install.mutateAsync({ source: computer, check }).then(() => onDone(`${title} ${version} is installed.`), () => {})}>Allow and install</Button>
    </>}>
    <NewAccess version={version} items={check.runtimeWidening} />
    <p className="text-sm text-haku-secondary">Until then, the previous build keeps running.</p>
    {install.isError && <Alert variant="error" role="alert" className="mt-4"><StudioIcon icon={AlertCircleIcon} aria-hidden /><AlertTitle>{fileProblem(install.error)}</AlertTitle></Alert>}
  </ResponsiveOverlay>
}

/** On an extension's page, while a build of it waits for the Owner. */
export function WaitingBuildAlert({ extension, onDone }: { extension: InstalledExtension; onDone: Done }) {
  const computer = useComputers().data?.find(item => item.waiting && item.extension.id === extension.packageKey)
  if (!computer) return null
  return <div className={cn("border-b border-haku-divider-subtle py-4", inset)}>
    <Alert variant="warning" role="status"><StudioIcon icon={Alert02Icon} aria-hidden />
      <AlertTitle>{computer.waiting!.first ? `A build from ${computer.name} is ready to try.` : "The newest build needs new access."}</AlertTitle>
      <AlertAction><ReviewBuild computer={computer} onDone={onDone} /></AlertAction>
    </Alert>
  </div>
}
