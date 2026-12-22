import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { Delete02Icon, PencilEdit02Icon, Key01Icon, PowerIcon, ReloadIcon } from "@hugeicons/core-free-icons"
import { useId, useRef, useState, type FormEvent, type RefObject } from "react"
import { Link, useNavigate } from "react-router"
import { studioApi, type Integration } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { keys, useFleet } from "@/api/queries"
import { StudioIcon } from "@/components/haku/icon"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { integrationKeys, refreshIntegrations, useProvider } from "./data"
import { EditIntegrationConnection, useIntegrationConnection } from "./integration-connection"
import { useAddressSignIn } from "./address-sign-in"

const actions = {
  enable: { label: "Enable connection", description: "Haku reconnects to the provider. Its resources are available again when fresh data arrives." },
  disable: { label: "Disable connection", description: "Haku pauses the connection. Its resources are unavailable until it is enabled and reports fresh data." },
  rotate: { label: "Rotate token", description: "Haku verifies the new token with the original provider before saving it." },
  retire: { label: "Retire connection", description: "Haku removes this connection, its saved token or sign-in, and its resources. Adding the provider again creates a new connection." },
} as const

type Action = keyof typeof actions

export function IntegrationLifecycle({ integration, phone, fallbackFocus }: {
  integration: Integration
  phone: boolean
  fallbackFocus: RefObject<HTMLHeadingElement | null>
}) {
  const [action, setAction] = useState<Action | null>(null)
  const [open, setOpen] = useState(false)
  const [editing, setEditing] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const connection = useIntegrationConnection(integration)
  const [notice, setNotice] = useState("")
  const trigger = useRef<HTMLButtonElement | null>(null)
  const navigate = useNavigate()
  const client = useQueryClient()
  const provider = useProvider(integration)
  // A connection that signed in on its provider's page does so again, rather than rotating a token.
  const signIn = useAddressSignIn()
  const signedIn = provider?.signsInAtAddress === true && connection.data?.signedIn === true

  function show(next: Action, button: HTMLButtonElement) {
    if (next === "retire") void client.invalidateQueries({ queryKey: keys.spaces })
    trigger.current = button
    setNotice("")
    setAction(next)
    setOpen(true)
  }

  const toggle = integration.enabled ? "disable" : "enable"
  return <div className="flex w-full flex-wrap items-center gap-2">
    <Button variant="outline" disabled={!connection.data || !provider} onClick={event => {
      trigger.current = event.currentTarget
      setNotice("")
      setEditing(true)
      setEditOpen(true)
    }}>
      <StudioIcon icon={PencilEdit02Icon} />Edit connection
    </Button>
    <Button variant="outline" onClick={event => show(toggle, event.currentTarget)}>
      <StudioIcon icon={PowerIcon} />{actions[toggle].label}
    </Button>
    {signedIn && provider && connection.data && <Button variant="outline" loading={signIn.isPending || signIn.isSuccess} onClick={() => signIn.mutate({
      provider: provider.id, endpoint: connection.data.endpoint, name: integration.name, integrationId: integration.id, allowDeviceControl: integration.allowDeviceControl,
    })}>
      <StudioIcon icon={Key01Icon} />Sign in again
    </Button>}
    {/* Without an address, as after a restored backup, Edit connection asks for both. */}
    {!signedIn && provider?.token && connection.data?.endpoint !== "" && <Button variant="outline" onClick={event => show("rotate", event.currentTarget)}>
      <StudioIcon icon={Key01Icon} />Rotate token
    </Button>}
    <Button variant="destructive-outline" onClick={event => show("retire", event.currentTarget)}>
      <StudioIcon icon={Delete02Icon} />Retire connection
    </Button>
    {signIn.isError && <p role="alert" className="w-full text-sm text-destructive-foreground">{problemMessage(signIn.error)}</p>}
    <p role="status" className={notice ? "w-full text-sm text-haku-secondary" : "sr-only"}>{notice}</p>
    {action && <ActionDialog key={action} action={action} integration={integration} phone={phone} open={open}
      onOpenChange={setOpen} onDone={message => {
        if (action === "retire") {
          navigate("/integrations", { replace: true })
          return
        }
        setNotice(message)
        setOpen(false)
      }}
      onDismissed={() => setAction(null)}
      finalFocus={() => trigger.current ?? fallbackFocus.current} />}
    {editing && connection.data && provider && <EditIntegrationConnection integration={integration} provider={provider}
      endpoint={connection.data.endpoint} phone={phone} open={editOpen} onOpenChange={setEditOpen}
      onDone={message => { setNotice(message); setEditOpen(false) }} onDismissed={() => setEditing(false)}
      finalFocus={() => trigger.current ?? fallbackFocus.current} />}
  </div>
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
  const blocked = isRetire && (!impact.isSuccess || impact.isFetching || Boolean(impact.data.displayIds.length))
  const valid = isRetire ? value === integration.name : !isRotate || Boolean(value.trim()) && !/[\p{Cc}\p{Cs}]/u.test(value)
  const { label, description } = actions[action]
  const change = useMutation({
    gcTime: 0,
    mutationFn: async () => {
      if (isRetire) {
        await studioApi.retireIntegration(integration.id)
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

function RetirementImpact({ impact }: { impact: Awaited<ReturnType<typeof studioApi.integrationImpact>> }) {
  const fleet = useFleet()
  const { displayIds, resourceCount } = impact
  return <div className="grid gap-3 text-sm">
    <p>{resourceCount} {resourceCount === 1 ? "resource will be retired" : "resources will be retired"}.</p>
    {displayIds.length > 0 && <Alert variant="warning">
      <p>Remove the connection’s dependencies before retiring it.</p>
      <ul className="list-disc ps-5">{displayIds.map((id, index) => <li key={id}>
        <Link className="underline" to={`/displays/${id}`}>{fleet.displays.find(display => display.id === id)?.name ?? `Affected display ${index + 1}`}</Link>
      </li>)}</ul>
    </Alert>}
  </div>
}
