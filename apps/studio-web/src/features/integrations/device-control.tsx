import { ReloadIcon } from "@hugeicons/core-free-icons"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useRef, useState } from "react"
import { studioApi, type Integration } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { StudioIcon } from "@/components/haku/icon"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { integrationKeys, refreshIntegrations } from "./data"

/** Whether displays may control what this connection has (ADR-025). It asks first, naming what changes. */
export function DeviceControlSwitch({ integration, phone, className }: { integration: Integration; phone: boolean; className?: string }) {
  const [target, setTarget] = useState<boolean | null>(null)
  const [open, setOpen] = useState(false)
  const control = useRef<HTMLElement>(null)
  return <>
    <Switch ref={control} aria-label="Device control" checked={integration.allowDeviceControl} className={className}
      onCheckedChange={checked => { setTarget(checked === true); setOpen(true) }} />
    {target !== null && <PolicyDialog integration={integration} enabled={target} phone={phone}
      open={open} onOpenChange={setOpen} afterClose={() => setTarget(null)} finalFocus={() => control.current} />}
  </>
}

function PolicyDialog({ integration, enabled, phone, open, onOpenChange, afterClose, finalFocus }: {
  integration: Integration
  enabled: boolean
  phone: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  afterClose: () => void
  finalFocus: () => HTMLElement | null
}) {
  const client = useQueryClient()
  const pending = useRef(false)
  const title = useRef<HTMLSpanElement>(null)
  const impact = useQuery({
    queryKey: integrationKeys.impact(integration.id),
    queryFn: ({ signal }) => studioApi.integrationWriteImpact(integration.id, signal),
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
  })
  const change = useMutation({
    mutationFn: () => studioApi.setIntegrationWritePolicy(integration.id, enabled),
    onSuccess: async result => {
      await client.cancelQueries({ queryKey: integrationKeys.detail(result.id) })
      client.setQueryData(integrationKeys.detail(result.id), result)
      void client.invalidateQueries({ queryKey: integrationKeys.resources(result.id) })
      void refreshIntegrations(client)
      onOpenChange(false)
    },
    onSettled: () => { pending.current = false },
  })
  const action = enabled ? "Allow device control" : "Turn off device control"
  const cancel = <Button variant="ghost" disabled={change.isPending} onClick={() => onOpenChange(false)}>Cancel</Button>
  const confirm = <Button variant={enabled ? "jade" : "destructive-outline"} loading={change.isPending}
    disabled={enabled && (!impact.isSuccess || impact.isFetching)} onClick={() => {
      if (pending.current) return
      pending.current = true
      change.mutate()
    }}>{action}</Button>

  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={next => { if (!pending.current) onOpenChange(next) }}
    onOpenChangeComplete={next => { if (!next) afterClose() }} finalFocus={finalFocus}
    title={<span ref={title} tabIndex={-1} className="outline-none">{action} for {integration.name}?</span>}
    description={enabled ? "Anyone at a paired display can use its published controls."
      : "Published controls become read-only and waiting commands are cancelled."}
    initialFocus={title}
    footer={phone ? <>{confirm}{cancel}</> : <>{cancel}{confirm}</>}>
    <div className="grid gap-4">
      {impact.isFetching && <p role="status" className="flex items-center gap-2"><Spinner />Checking published controls…</p>}
      {impact.isError && <div className="grid gap-2">
        <Alert variant="error">Couldn’t load the affected controls.</Alert>
        <Button variant="outline" className="justify-self-start" onClick={() => void impact.refetch()}><StudioIcon icon={ReloadIcon} />Try again</Button>
      </div>}
      {impact.isSuccess && !impact.isFetching && (impact.data.length ? <ul aria-label="Affected displays">
        {impact.data.map(display => <li key={display.id} className="border-b border-haku-divider-subtle py-3">
          <p className="font-medium">{display.displayName} <span className="text-xs font-normal text-haku-secondary">· {display.spaceName}</span></p>
          <p className="text-sm text-haku-secondary">{display.controls.map(control => control.resourceLabel).join(", ")}</p>
        </li>)}
      </ul> : <p className="text-sm text-haku-secondary">No published controls currently use this connection.</p>)}
      {change.isError && <Alert variant="error">{problemMessage(change.error)}</Alert>}
    </div>
  </ResponsiveOverlay>
}
