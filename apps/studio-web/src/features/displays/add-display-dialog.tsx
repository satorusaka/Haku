import { useId, useRef, useState, type FormEvent } from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useNavigate } from "react-router"
import { AlertCircleIcon, Tv02Icon as DisplayIcon } from "@hugeicons/core-free-icons"
import {
  displayRequestCodeLength, displayRequestCodeSchema, formatDisplayRequestCode, normalizeDisplayRequestCode,
} from "@haku/contracts"
import { kioskUrl, studioApi, type Display, type Space } from "@/api/client"
import { fieldIssues, problemMessage } from "@/api/errors"
import { keys, useDisplayRequests } from "@/api/queries"
import { RequestError } from "@haku/browser"
import { StudioIcon } from "@/components/haku/icon"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { OTPField, OTPFieldInput, OTPFieldSeparator } from "@/components/ui/otp-field"
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control"
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"
import { useMediaQuery } from "@/shell/use-media-query"
import { ago, screenSize } from "./screen-labels"

/**
 * Adds the screen showing a code (device-first pairing, HAK-407). The Owner types the code, or arrives with it filled in
 * from the tray or the screen's QR code, checks it matches the screen, then adds it as a new display or onto an
 * existing one. With `display` set, the screen can only go onto that display (Pair screen, Replace screen).
 */
export function AddDisplayDialog({ open, onOpenChange, onDismissed, finalFocus, initialCode = "", display, spaces, displays, defaultSpace, onCreateWithoutScreen }: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onDismissed: () => void
  finalFocus?: () => HTMLElement | null
  initialCode?: string
  /** Pair onto this display only. */
  display?: Display
  spaces: Space[]
  displays: Display[]
  defaultSpace?: string | null
  /** Shown while no screen matches: today's New display form, for designing before the hardware arrives. */
  onCreateWithoutScreen?: () => void
}) {
  const phone = useMediaQuery("(width < 768px)")
  const formId = useId()
  const navigate = useNavigate()
  const client = useQueryClient()
  const [code, setCode] = useState(() => normalizeDisplayRequestCode(initialCode).slice(0, displayRequestCodeLength))
  const [target, setTarget] = useState<"new" | "existing">(display ? "existing" : "new")
  const [name, setName] = useState("")
  const [spaceId, setSpaceId] = useState<string | null>(defaultSpace ?? spaces[0]?.id ?? null)
  const [displayId, setDisplayId] = useState<string | null>(display?.id ?? displays[0]?.id ?? null)
  const [submitted, setSubmitted] = useState(false)
  const nameInput = useRef<HTMLInputElement>(null)
  const requests = useDisplayRequests(open)
  const complete = displayRequestCodeSchema.safeParse(code).success
  const match = complete ? requests.data?.items.find(request => request.code === code) : undefined
  const wrong = (complete && requests.isSuccess && !match) || code.length === displayRequestCodeLength && !complete
  const chosen = display ?? displays.find(item => item.id === displayId)
  const chosenScreen = useQuery({
    enabled: open && Boolean(match) && target === "existing" && Boolean(chosen),
    queryKey: keys.screen(chosen?.id ?? ""),
    queryFn: ({ signal }) => studioApi.displayScreen(chosen!.id, signal),
  })

  const finish = async (id: string) => {
    await Promise.all([
      client.invalidateQueries({ queryKey: keys.spaces }),
      client.invalidateQueries({ queryKey: keys.displayRequests }),
      client.invalidateQueries({ queryKey: keys.notifications }),
      client.invalidateQueries({ queryKey: keys.screen(id) }),
    ])
  }
  const approve = useMutation({
    mutationFn: () => studioApi.approveDisplayRequest({
      code,
      target: target === "new" ? { kind: "new", name: name.trim(), spaceId: spaceId! } : { kind: "existing", displayId: chosen!.id },
    }),
    onSuccess: async result => {
      await finish(result.displayId)
      onOpenChange(false)
      navigate(`/displays/${result.displayId}`)
    },
  })
  const deny = useMutation({
    mutationFn: () => studioApi.denyDisplayRequest(match!.id),
    onSuccess: async () => {
      await finish("")
      onOpenChange(false)
    },
  })
  const busy = approve.isPending || deny.isPending
  const notFound = approve.error instanceof RequestError && approve.error.status === 404
  const nameError = fieldIssues(approve.error).name ?? (submitted && target === "new" && !name.trim() ? "Enter a display name." : undefined)

  function submit(event: FormEvent) {
    event.preventDefault()
    if (busy || !match) return
    setSubmitted(true)
    if (target === "new" && !name.trim()) return nameInput.current?.focus()
    if (target === "new" ? !spaceId : !chosen) return
    approve.mutate()
  }

  const title = display ? `Pair a screen to ${display.name}` : "Add display"
  const action = target === "new" ? "Add display" : `Pair to ${chosen?.name ?? "display"}`
  const spaceItems = spaces.map(space => ({ value: space.id, label: space.name }))
  const displayItems = displays.map(item => ({ value: item.id, label: item.name }))
  const spaceName = new Map(spaces.map(space => [space.id, space.name]))

  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={next => { if (!busy) onOpenChange(next) }}
    onOpenChangeComplete={next => { if (!next) onDismissed() }}
    title={title} description="Enter the code shown on the screen you want to add."
    initialFocus={phone || code ? false : undefined} finalFocus={finalFocus}
    footer={<>
      {match ? <Button variant="ghost" className="text-destructive-foreground sm:me-auto" loading={deny.isPending} disabled={approve.isPending} onClick={() => deny.mutate()}>Deny</Button>
        : onCreateWithoutScreen && !display && <Button variant="ghost" className="sm:me-auto" onClick={onCreateWithoutScreen}>Create without a screen</Button>}
      <Button variant="ghost" disabled={busy} onClick={() => onOpenChange(false)}>Cancel</Button>
      <Button variant="jade" type="submit" form={formId} disabled={!match || deny.isPending} loading={approve.isPending}>{action}</Button>
    </>}>
    <form id={formId} className="grid gap-5" onSubmit={submit} noValidate>
      {approve.isError && !notFound && <Alert variant="error">{problemMessage(approve.error, "create-display")}</Alert>}
      {deny.isError && <Alert variant="error">{problemMessage(deny.error)}</Alert>}
      {requests.isError && <Alert variant="error">{problemMessage(requests.error)}</Alert>}
      <Field invalid={wrong || notFound}>
        <FieldLabel>Code on the screen</FieldLabel>
        <OTPField length={displayRequestCodeLength} size="lg" validationType="alphanumeric" className="font-mono"
          normalizeValue={value => normalizeDisplayRequestCode(value)} value={code} aria-label="Code on the screen"
          onValueChange={value => { setCode(normalizeDisplayRequestCode(value)); approve.reset() }}>
          {[0, 1, 2].map(index => <OTPFieldInput key={index} aria-invalid={wrong || undefined} className="font-mono uppercase" />)}
          <OTPFieldSeparator />
          {[3, 4, 5].map(index => <OTPFieldInput key={index} aria-invalid={wrong || undefined} className="font-mono uppercase" />)}
        </OTPField>
        {wrong || notFound
          ? <FieldDescription className="text-destructive-foreground">No screen is showing this code. Check it, or wait for the screen’s new code.</FieldDescription>
          : match
            ? <FieldDescription>Check that the screen in front of you shows <span className="font-mono text-haku-primary">{formatDisplayRequestCode(match.code)}</span> before you add it.</FieldDescription>
            : complete && requests.isPending
              ? <FieldDescription role="status">Looking for this screen…</FieldDescription>
              : <FieldDescription>Open <span className="font-mono text-haku-primary">{kioskUrl()}</span> on the new screen to see its code.</FieldDescription>}
      </Field>

      {match && <>
        <div className="flex items-center gap-3 rounded-lg border border-haku-divider bg-haku-raised px-3 py-2.5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-md border border-haku-divider text-haku-secondary"><StudioIcon icon={DisplayIcon} strokeWidth={1.5} /></span>
          <div className="grid min-w-0 gap-0.5">
            <span className="text-[13px] text-haku-primary">{screenSize(match.screen)}</span>
            <span className="truncate font-mono text-[11px] tracking-[0.04em] text-haku-tertiary">
              {match.client.browser} · {match.client.os} · {match.client.address} · {ago(match.createdAt)}
            </span>
          </div>
        </div>

        {!display && <div className="grid gap-2">
          <span className="text-sm">Add it as</span>
          <SegmentedControl size="sm" role="group" aria-label="Add it as" className="w-full">
            <SegmentedControlItem className="flex-1" aria-pressed={target === "new"} data-pressed={target === "new" || undefined} onClick={() => setTarget("new")}>New display</SegmentedControlItem>
            <SegmentedControlItem className="flex-1" aria-pressed={target === "existing"} data-pressed={target === "existing" || undefined}
              disabled={!displays.length} onClick={() => setTarget("existing")}>Existing display</SegmentedControlItem>
          </SegmentedControl>
        </div>}

        {target === "new" ? <div className={cn("grid gap-4", !phone && spaces.length > 1 && "grid-cols-[1fr_180px]")}>
          <Field invalid={Boolean(nameError)}>
            <FieldLabel>Display name</FieldLabel>
            <Input ref={nameInput} value={name} maxLength={120} placeholder="Living room"
              onChange={event => { setName(event.target.value); if (approve.isError) approve.reset() }} />
            {nameError && <FieldError match>{nameError}</FieldError>}
          </Field>
          {spaces.length > 1 && <Field>
            <FieldLabel>Space</FieldLabel>
            <Select items={spaceItems} value={spaceId} onValueChange={setSpaceId}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectPopup alignItemWithTrigger={false}>{spaceItems.map(item => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectPopup>
            </Select>
          </Field>}
          <p className={cn(!phone && spaces.length > 1 && "col-span-2", "m-0 -mt-2 text-xs text-muted-foreground")}>Screen size and orientation come from the device. You can calibrate them later.</p>
        </div> : <div className="grid gap-3">
          {!display && <Field>
            <FieldLabel>Display</FieldLabel>
            <Select items={displayItems} value={displayId} onValueChange={setDisplayId}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectPopup alignItemWithTrigger={false}>{displays.map(item => <SelectItem key={item.id} value={item.id}>
                {item.name}<span className="ms-auto ps-3 text-haku-tertiary">{spaceName.get(item.spaceId)}</span>
              </SelectItem>)}</SelectPopup>
            </Select>
            <FieldDescription>The screen shows this display’s pages and settings.</FieldDescription>
          </Field>}
          {chosen && chosenScreen.data && <Alert variant="warning">
            <StudioIcon icon={AlertCircleIcon} />
            <AlertDescription>{chosen.name} is paired with another browser. Pairing this one unpairs that browser.</AlertDescription>
          </Alert>}
        </div>}
      </>}
    </form>
  </ResponsiveOverlay>
}
