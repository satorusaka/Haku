import { useState } from "react"
import { Tv02Icon as DisplayIcon, AlertCircleIcon } from "@hugeicons/core-free-icons"
import { StudioIcon } from "@/components/haku/icon"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { OTPField, OTPFieldInput, OTPFieldSeparator } from "@/components/ui/otp-field"
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control"
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "@/components/ui/select"
import { cn } from "@/lib/utils"

export type WaitingDevice = {
  code: string
  size: string
  orientation: string
  browser: string
  address: string
  asked: string
}

/** Mock: Add display by the code a new browser shows (device-first pairing). */
export function AddDisplayDialog({ phone, open, onOpenChange, device, initialCode, initialTarget = "new", wrongCode, existing, spaces }: {
  phone: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  device: WaitingDevice
  initialCode: string
  initialTarget?: "new" | "existing"
  wrongCode?: boolean
  existing: { id: string; name: string; space: string; paired: boolean }[]
  spaces: string[]
}) {
  const [code, setCode] = useState(initialCode)
  const [target, setTarget] = useState(initialTarget)
  const [name, setName] = useState("")
  const [space, setSpace] = useState<string | null>(spaces[0] ?? null)
  const [replace, setReplace] = useState<string | null>(existing[0]?.id ?? null)
  const found = code.length === 6 && !wrongCode
  const chosen = existing.find(display => display.id === replace)
  const spaceItems = spaces.map(value => ({ value, label: value }))
  const displayItems = existing.map(display => ({ value: display.id, label: display.name }))

  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={onOpenChange} onOpenChangeComplete={() => undefined}
    title="Add display" description="Enter the code shown on the screen you want to add."
    initialFocus={false} finalFocus={() => null}
    footer={<>
      {found && <Button variant="ghost" className="text-destructive-foreground sm:me-auto">Deny</Button>}
      <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
      <Button variant="jade" disabled={!found}>{target === "new" ? "Add display" : `Pair to ${chosen?.name ?? "display"}`}</Button>
    </>}>
    <div className="grid gap-5">
      <Field invalid={wrongCode}>
        <FieldLabel>Code on the screen</FieldLabel>
        <OTPField length={6} size="lg" validationType="alphanumeric" normalizeValue={value => value.toUpperCase()} value={code} onValueChange={value => setCode(value.toUpperCase())} aria-label="Code on the screen" className="font-mono">
          {[0, 1, 2].map(index => <OTPFieldInput key={index} aria-invalid={wrongCode || undefined} className="font-mono uppercase" />)}
          <OTPFieldSeparator />
          {[3, 4, 5].map(index => <OTPFieldInput key={index} aria-invalid={wrongCode || undefined} className="font-mono uppercase" />)}
        </OTPField>
        {wrongCode
          ? <FieldDescription className="text-destructive-foreground">No screen is showing this code. Check it, or wait for the screen's new code.</FieldDescription>
          : <FieldDescription>Open <span className="font-mono text-haku-primary">haku.home/display</span> on the new screen to see its code.</FieldDescription>}
      </Field>

      {found && <>
        <div className="flex items-center gap-3 rounded-lg border border-haku-divider bg-haku-raised px-3 py-2.5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-md border border-haku-divider text-haku-secondary"><StudioIcon icon={DisplayIcon} strokeWidth={1.5} /></span>
          <div className="grid min-w-0 gap-0.5">
            <span className="text-[13px] text-haku-primary">{device.size} · {device.orientation}</span>
            <span className="truncate font-mono text-[11px] tracking-[0.04em] text-haku-tertiary">{device.browser} · {device.address} · {device.asked}</span>
          </div>
        </div>

        <div className="grid gap-2">
          <span className="text-sm">Add it as</span>
          <SegmentedControl className="w-full">
            <SegmentedControlItem className="flex-1" data-checked={target === "new" || undefined} onClick={() => setTarget("new")}>New display</SegmentedControlItem>
            <SegmentedControlItem className="flex-1" data-checked={target === "existing" || undefined} onClick={() => setTarget("existing")}>Existing display</SegmentedControlItem>
          </SegmentedControl>
        </div>

        {target === "new" ? <div className={cn("grid gap-4", !phone && "grid-cols-[1fr_180px]")}>
          <Field>
            <FieldLabel>Display name</FieldLabel>
            <Input value={name} onChange={event => setName(event.target.value)} placeholder="Living room" />
          </Field>
          <Field>
            <FieldLabel>Space</FieldLabel>
            <Select items={spaceItems} value={space} onValueChange={setSpace}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectPopup alignItemWithTrigger={false}>{spaceItems.map(item => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}</SelectPopup>
            </Select>
          </Field>
          <p className={cn(!phone && "col-span-2", "-mt-2 m-0 text-xs text-muted-foreground")}>Screen size and orientation come from the device. You can calibrate them later.</p>
        </div> : <div className="grid gap-3">
          <Field>
            <FieldLabel>Display</FieldLabel>
            <Select items={displayItems} value={replace} onValueChange={setReplace}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectPopup alignItemWithTrigger={false}>{existing.map(display => <SelectItem key={display.id} value={display.id}>{display.name}<span className="ms-auto ps-3 text-haku-tertiary">{display.space}</span></SelectItem>)}</SelectPopup>
            </Select>
            <FieldDescription>The screen shows this display's pages and settings.</FieldDescription>
          </Field>
          {chosen?.paired && <Alert variant="warning">
            <StudioIcon icon={AlertCircleIcon} />
            <AlertDescription>{chosen.name} is paired with another browser. Pairing this one unpairs that browser.</AlertDescription>
          </Alert>}
        </div>}
      </>}
    </div>
  </ResponsiveOverlay>
}
