import type { V1IntegrationImpact } from "@haku/contracts"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { ArrowDataTransferHorizontalIcon, Delete02Icon, PencilEdit02Icon, Key01Icon, PowerIcon, ReloadIcon } from "@hugeicons/core-free-icons"
import { useEffect, useId, useRef, useState, type FormEvent, type RefObject } from "react"
import { Link, useNavigate } from "react-router"
import { studioApi, type Integration } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { keys } from "@/api/queries"
import { ActionMenu } from "@/components/haku/action-menu"
import { Fact, LossesFact, LossesWarning } from "@/components/haku/display-losses"
import { StudioIcon } from "@/components/haku/icon"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { MenuItem } from "@/components/ui/menu"
import { integrationKeys, refreshIntegrations, useProvider, type useReconnectIntegration } from "./data"
import { EditIntegrationConnection, useIntegrationConnection } from "./integration-connection"
import { useAddressSignIn } from "./address-sign-in"

const actions = {
  enable: { label: "Enable connection", description: undefined },
  disable: { label: "Disable connection", description: "Its resources are unavailable until you enable it again." },
  rotate: { label: "Rotate token", description: undefined },
  retire: { label: "Retire connection", description: "You can’t undo this." },
} as const

type Action = keyof typeof actions

/** The buttons and menu at the top of an integration's page, with the dialogs they open. */
export function IntegrationActions({ integration, phone, fallbackFocus, reconnect, offerReconnect, onNotice, rotateRef }: {
  integration: Integration
  phone: boolean
  fallbackFocus: RefObject<HTMLHeadingElement | null>
  reconnect: ReturnType<typeof useReconnectIntegration>
  /** False when the page already offers it. */
  offerReconnect: boolean
  onNotice: (message: string) => void
  /** Opens Rotate token from elsewhere on the page. */
  rotateRef?: RefObject<(() => void) | null>
}) {
  const [action, setAction] = useState<Action | null>(null)
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const connection = useIntegrationConnection(integration)
  const trigger = useRef<HTMLButtonElement | null>(null)
  const menu = useRef<HTMLButtonElement>(null)
  const navigate = useNavigate()
  const client = useQueryClient()
  const provider = useProvider(integration)
  const signIn = useSignInAgain(integration)

  function show(next: Action, button: HTMLButtonElement | null) {
    if (next === "retire") void client.invalidateQueries({ queryKey: keys.spaces })
    trigger.current = button
    onNotice("")
    setAction(next)
    setOpen(true)
  }
  useEffect(() => {
    if (!rotateRef) return
    rotateRef.current = () => show("rotate", null)
    return () => { rotateRef.current = null }
  })

  return <>
    <Button variant="outline" disabled={!connection.data || !provider} onClick={event => {
      trigger.current = event.currentTarget
      onNotice("")
      setEditing(true)
      setEditOpen(true)
    }}><StudioIcon icon={PencilEdit02Icon} aria-hidden />Edit connection</Button>
    {!integration.enabled ? <Button variant="outline" onClick={event => show("enable", event.currentTarget)}><StudioIcon icon={PowerIcon} aria-hidden />Enable connection</Button>
      : offerReconnect && <Button variant="outline" loading={reconnect.isPending} onClick={() => reconnect.mutate()}><StudioIcon icon={ReloadIcon} aria-hidden />Reconnect</Button>}
    <ActionMenu label="Integration actions" triggerRef={menu}>
      {signIn.available && <MenuItem closeOnClick disabled={signIn.pending} onClick={signIn.start}><StudioIcon icon={Key01Icon} aria-hidden />Sign in again</MenuItem>}
      {/* Without an address, as after a restored backup, Edit connection asks for both. */}
      {!signIn.available && provider?.token && connection.data && connection.data.endpoint !== "" && <MenuItem closeOnClick onClick={() => show("rotate", menu.current)}>
        <StudioIcon icon={Key01Icon} aria-hidden />Rotate token</MenuItem>}
      <MenuItem render={<Link to={`/integrations/${integration.id}/replace`} />}><StudioIcon icon={ArrowDataTransferHorizontalIcon} aria-hidden />Replace with another…</MenuItem>
      {integration.enabled && <MenuItem closeOnClick onClick={() => show("disable", menu.current)}><StudioIcon icon={PowerIcon} aria-hidden />Disable connection</MenuItem>}
      <MenuItem closeOnClick variant="destructive" onClick={() => show("retire", menu.current)}><StudioIcon icon={Delete02Icon} aria-hidden />Retire connection</MenuItem>
    </ActionMenu>
    {signIn.error && <p role="alert" className="w-full text-sm text-destructive-foreground">{problemMessage(signIn.error)}</p>}
    {action && <ActionDialog key={action} action={action} integration={integration} phone={phone} open={open}
      onOpenChange={setOpen} onDone={message => {
        if (action === "retire") {
          navigate("/integrations", { replace: true })
          return
        }
        onNotice(message)
        setOpen(false)
      }}
      onDismissed={() => setAction(null)}
      finalFocus={() => trigger.current?.isConnected ? trigger.current : fallbackFocus.current} />}
    {editing && connection.data && provider && <EditIntegrationConnection integration={integration} provider={provider}
      endpoint={connection.data.endpoint} phone={phone} open={editOpen} onOpenChange={setEditOpen}
      onDone={message => { onNotice(message); setEditOpen(false) }} onDismissed={() => setEditing(false)}
      finalFocus={() => trigger.current ?? fallbackFocus.current} />}
  </>
}

/** A connection that signed in on its provider's page does so again, rather than rotating a token. */
export function useSignInAgain(integration: Integration) {
  const provider = useProvider(integration)
  const connection = useIntegrationConnection(integration).data
  const signIn = useAddressSignIn()
  return {
    available: provider?.signsInAtAddress === true && connection?.signedIn === true,
    pending: signIn.isPending || signIn.isSuccess, error: signIn.error,
    start: () => { if (provider && connection) signIn.mutate({
      extensionId: provider.extensionId, endpoint: connection.endpoint, name: integration.name, integrationId: integration.id, allowDeviceControl: integration.allowDeviceControl,
    }) },
  }
}

function ActionDialog({ action, integration, phone, open, onOpenChange, onDone, onDismissed, finalFocus }: {
  action: Action
  integration: Integration
  phone: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  onDone: (message: string) => void
  onDismissed: () => void
  finalFocus: () => HTMLElement | false | null
}) {
  const client = useQueryClient()
  const formId = useId()
  const input = useRef<HTMLInputElement>(null)
  const cancel = useRef<HTMLButtonElement>(null)
  const pending = useRef(false)
  const [value, setValue] = useState("")
  const [submitted, setSubmitted] = useState(false)
  const isRetire = action === "retire"
  const isRotate = action === "rotate"
  const impact = useQuery({
    queryKey: ["integrations", integration.id, "retirement-impact"],
    queryFn: ({ signal }) => studioApi.integrationImpact(integration.id, signal),
    enabled: isRetire,
    refetchOnMount: "always",
  })
  const blocked = isRetire && (!impact.isSuccess || impact.isFetching)
  const valid = isRetire ? value === integration.name : !isRotate || Boolean(value.trim()) && !/[\p{Cc}\p{Cs}]/u.test(value)
  const { label, description } = actions[action]
  const change = useMutation({
    gcTime: 0,
    mutationFn: async () => {
      if (isRetire) {
        await studioApi.retireIntegration(integration.id, { allowRemoval: true })
        return null
      }
      if (isRotate) return studioApi.rotateIntegrationCredential(integration.id, value)
      return studioApi.setIntegrationEnabled(integration.id, action === "enable")
    },
    onSuccess: async result => {
      await client.cancelQueries({ queryKey: integrationKeys.list })
      if (result) {
        client.setQueryData(integrationKeys.detail(integration.id), result)
        client.setQueryData<Integration[]>(integrationKeys.list, current => current?.map(item => item.id === result.id ? result : item))
        void client.invalidateQueries({ queryKey: integrationKeys.detail(integration.id) })
      } else {
        client.setQueryData<Integration[]>(integrationKeys.list, current => current?.filter(item => item.id !== integration.id))
      }
      void refreshIntegrations(client)
      setValue("")
      onDone(action === "rotate" ? "Token rotated." : action === "enable" ? "Connection enabled." : action === "disable" ? "Connection disabled." : "")
      if (isRetire) {
        client.removeQueries({ queryKey: ["integrations", integration.id] })
        // Displays, drafts and defaults may have changed with it.
        void client.invalidateQueries()
      }
    },
    onError: () => { if (isRetire) void impact.refetch() },
  })

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current || blocked) return
    setSubmitted(true)
    if (!valid) return input.current?.focus()
    pending.current = true
    try {
      await change.mutateAsync()
    } catch {
      // The dialog renders the server error so the Owner can retry.
    } finally {
      pending.current = false
    }
  }

  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={next => { if (!pending.current) onOpenChange(next) }}
    onOpenChangeComplete={next => { if (!next) onDismissed() }} title={`${label} for ${integration.name}?`}
    description={description} initialFocus={isRotate && !phone ? input : cancel} finalFocus={finalFocus}
    footer={<>
      <Button ref={cancel} variant="ghost" disabled={change.isPending} onClick={() => onOpenChange(false)}>Cancel</Button>
      <Button type="submit" form={formId} loading={change.isPending} disabled={blocked}
        variant={isRetire || action === "disable" ? "destructive-outline" : "jade"}>{label}</Button>
    </>}>
    <form id={formId} className="grid gap-4" onSubmit={event => void submit(event)} noValidate>
      {isRetire && (impact.isPending ? <p role="status">Checking retirement impact…</p> :
        impact.isError ? <Alert variant="error">
          <p>{problemMessage(impact.error)}</p>
          <Button variant="outline" onClick={() => void impact.refetch()}><StudioIcon icon={ReloadIcon} />Retry impact check</Button>
        </Alert> : <RetirementImpact impact={impact.data} />)}
      {(isRotate || (isRetire && !blocked)) && <Field invalid={submitted && !valid}>
        <FieldLabel>{isRotate ? "New token" : "Connection name"}</FieldLabel>
        <Input ref={input} type={isRotate ? "password" : "text"} value={value}
          onChange={event => { setValue(event.target.value); change.reset() }}
          maxLength={isRotate ? 4096 : 120} autoComplete="off" disabled={change.isPending} required />
        {isRetire && <FieldDescription>Type {integration.name} to confirm retirement.</FieldDescription>}
        {submitted && !valid && <FieldError match>{isRotate ? "Enter a valid token." : "Enter the exact connection name."}</FieldError>}
      </Field>}
      {change.isError && <Alert variant="error">{problemMessage(change.error)}</Alert>}
    </form>
  </ResponsiveOverlay>
}

/** What goes with the connection: its resources, and the widgets that can't do without them. */
function RetirementImpact({ impact: { resourceCount, displays } }: { impact: V1IntegrationImpact }) {
  return <div>
    <dl className="divide-y divide-haku-divider-subtle">
      <Fact label="Resources">{resourceCount || "None"}</Fact>
      <LossesFact displays={displays} />
    </dl>
    <LossesWarning className="mt-4" displays={displays} also="Its saved sign-in and settings will be deleted." />
  </div>
}
