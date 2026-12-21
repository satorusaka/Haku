import { AlertCircleIcon, ArrowUpRight01Icon } from "@hugeicons/core-free-icons"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useId, useRef, useState, type FormEvent } from "react"
import { studioApi, type Integration } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { DetailRow } from "@/components/haku/detail-section"
import { StudioIcon } from "@/components/haku/icon"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { Alert, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { useInstalledExtensions } from "@/features/extensions/data"
import { validEndpoint } from "./add-integration"
import { AdapterSettingsFields, adapterSettingsInput, invalidAdapterSetting, savedAdapterValues, TestableAddress } from "./adapter-settings"
import { integrationKeys, refreshIntegrations } from "./data"
import { useHomeAssistantSignIn } from "./home-assistant-sign-in"

type EditableKind = "home-assistant" | "extension" | "adapter"

/** Every connection can be renamed; Home Assistant and adapter connections can also move. */
export const editableConnection = (integration: Integration): integration is Integration & { kind: EditableKind } =>
  integration.kind === "home-assistant" || integration.kind === "extension" || integration.kind === "adapter"

/** The Owner-only endpoint. Integration summaries leave it out, so it has its own request. */
export const useIntegrationConnection = (integration: Integration) => useQuery({
  queryKey: integrationKeys.connection(integration.id),
  queryFn: ({ signal }) => studioApi.integrationConnection(integration.id, signal),
  enabled: editableConnection(integration),
})

export function IntegrationAddressRow({ integration }: { integration: Integration }) {
  const connection = useIntegrationConnection(integration)
  if (!editableConnection(integration) || integration.kind === "extension") return null
  return <>
    <DetailRow label={integration.kind === "home-assistant" ? "Base URL" : "Adapter endpoint"} mono>
      {connection.data?.endpoint ?? (connection.isError ? "Unavailable" : "Loading…")}
    </DetailRow>
    {connection.data?.signedIn !== undefined && <DetailRow label="Sign-in">
      {connection.data.signedIn ? "Signed in with Home Assistant" : "Long-lived access token"}
    </DetailRow>}
  </>
}

/**
 * Edit a Home Assistant or external adapter connection: its name, address and, optionally, its token. A name-only
 * change keeps the live connection. A new address is tested again and needs the token, because Haku never sends a
 * saved token to a different address. The provider must stay the same, so bound widgets keep their resources.
 */
export function EditIntegrationConnection({ integration, endpoint, phone, open, onOpenChange, onDone, onDismissed, finalFocus }: {
  integration: Integration & { kind: EditableKind }
  endpoint: string
  phone: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  onDone: (message: string) => void
  onDismissed: () => void
  finalFocus: () => HTMLElement | false | null
}) {
  const homeAssistant = integration.kind === "home-assistant"
  // Extension code on this server: only its name and settings change. It has no address or token.
  const runtime = integration.kind === "extension"
  const client = useQueryClient()
  const formId = useId()
  const nameInput = useRef<HTMLInputElement>(null)
  const endpointInput = useRef<HTMLInputElement>(null)
  const tokenInput = useRef<HTMLInputElement>(null)
  const pending = useRef(false)
  const [form, setForm] = useState({ name: integration.name, endpoint, token: "" })
  const [submitted, setSubmitted] = useState(false)
  // The linked extension's adapter settings: plain ones start with their saved values, secrets start empty.
  const current = useIntegrationConnection(integration).data
  const saved = current?.settings
  // Home Assistant: Sign in with Home Assistant, or a long-lived access token, starting with the one it uses now.
  const signedIn = homeAssistant && current?.signedIn === true
  const [method, setMethod] = useState<"sign-in" | "token">(signedIn ? "sign-in" : "token")
  const signingIn = homeAssistant && method === "sign-in"
  const signIn = useHomeAssistantSignIn()
  const linked = (useInstalledExtensions().data ?? []).find(item => item.id === integration.extensionId)
  // Settings live on the Settings tab. A new address asks again only for secrets, which Haku never sends elsewhere.
  const addressMoved = form.endpoint.trim() !== endpoint
  const declared = addressMoved ? (linked?.manifest.adapter?.settings ?? []).filter(setting => setting.secret) : []
  const [settings, setSettings] = useState<Record<string, string> | null>(null)
  const values = settings ?? savedAdapterValues(saved)
  const settingsChanged = settings !== null && declared.some(setting => (settings[setting.key] ?? "").trim() !== (savedAdapterValues(saved)[setting.key] ?? ""))
  const name = form.name.trim()
  const address = form.endpoint.trim()
  const token = form.token.trim()
  const moved = address !== endpoint
  const validName = Boolean(name) && !/[\p{Cc}\p{Cs}]/u.test(name)
  const validUrl = runtime || validEndpoint(address, homeAssistant)
  // Leaving a sign-in for a token needs the token.
  const tokenRequired = moved || signedIn
  const validToken = signingIn || (token ? !/[\p{Cc}\p{Cs}]/u.test(token) : !tokenRequired)
  // A new address, or a switch from a token, signs in on Home Assistant's own page; a rename alone saves here.
  const needsSignIn = signingIn && (moved || !signedIn)
  const unchanged = name === integration.name && !moved && !(token && !signingIn) && !settingsChanged
  const reconnects = moved || Boolean(token) || settingsChanged
  const save = useMutation({
    gcTime: 0,
    mutationFn: () => studioApi.updateIntegration(integration.id, {
      kind: integration.kind, name, endpoint: address, ...(token && !signingIn ? { credential: token } : {}),
      ...(declared.length && (settingsChanged || moved) ? { settings: adapterSettingsInput(declared, values) } : {}),
    }),
    onSuccess: async result => {
      await client.cancelQueries({ queryKey: integrationKeys.list })
      client.setQueryData(integrationKeys.detail(integration.id), result)
      client.setQueryData<Integration[]>(integrationKeys.list, current => current?.map(item => item.id === result.id ? result : item))
      void client.invalidateQueries({ queryKey: integrationKeys.connection(integration.id) })
      void client.invalidateQueries({ queryKey: integrationKeys.detail(integration.id) })
      void refreshIntegrations(client)
      setForm(current => ({ ...current, token: "" }))
      setSettings(null)
      onDone(reconnects ? "Connection updated. Haku is reconnecting." : "Connection renamed.")
    },
  })

  function change(field: keyof typeof form, value: string) {
    setForm(current => ({ ...current, [field]: value }))
    save.reset()
    signIn.reset()
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current) return
    setSubmitted(true)
    if (!validName) return nameInput.current?.focus()
    if (!validUrl) return endpointInput.current?.focus()
    if (!validToken) return tokenInput.current?.focus()
    const unset = invalidAdapterSetting(declared, values, saved, moved)
    if (unset) return document.querySelector<HTMLInputElement>(`[name="adapter-setting-${unset.key}"]`)?.focus()
    if (unchanged && !needsSignIn) return onOpenChange(false)
    pending.current = true
    try {
      if (needsSignIn) {
        await signIn.mutateAsync({ endpoint: address, name, integrationId: integration.id, allowDeviceControl: integration.allowDeviceControl })
      } else await save.mutateAsync()
    } catch {
      // The dialog renders the server error so the Owner can retry.
    } finally {
      pending.current = false
    }
  }

  const busy = save.isPending || signIn.isPending || signIn.isSuccess
  const tokenLabel = homeAssistant ? "Long-lived access token" : "Adapter token"
  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={next => { if (!pending.current) onOpenChange(next) }}
    onOpenChangeComplete={next => { if (!next) onDismissed() }} finalFocus={finalFocus}
    initialFocus={phone ? undefined : nameInput}
    title="Edit connection"
    description={runtime ? "Rename this connection." : homeAssistant
      ? "Point Haku at the same Home Assistant server at a new address. Its widgets keep their devices."
      : "Point Haku at the same adapter at a new address. Its widgets keep their resources."}
    footer={<>
      <Button variant="ghost" disabled={busy} onClick={() => onOpenChange(false)}>Cancel</Button>
      {needsSignIn
        ? <Button variant="jade" type="submit" form={formId} loading={busy}>Sign in with Home Assistant<StudioIcon icon={ArrowUpRight01Icon} /></Button>
        : <Button variant="jade" type="submit" form={formId} loading={busy}>{reconnects ? "Test and save" : "Save"}</Button>}
    </>}>
    <form id={formId} noValidate onSubmit={event => void submit(event)} className="grid gap-4">
      <Field invalid={submitted && !validName}>
        <FieldLabel>Name</FieldLabel>
        <Input ref={nameInput} value={form.name} onChange={event => change("name", event.target.value)} maxLength={120}
          disabled={busy} required />
        {submitted && !validName && <FieldError match>Enter a connection name.</FieldError>}
      </Field>
      {!runtime && <>
      <Field invalid={submitted && !validUrl}>
        <FieldLabel>{homeAssistant ? "Base URL" : "Adapter endpoint"}</FieldLabel>
        <TestableAddress label={homeAssistant ? "Base URL" : "Adapter endpoint"} value={form.endpoint} disabled={busy}
          run={typed => studioApi.testIntegrationAddress({ kind: homeAssistant ? "home-assistant" : "adapter", endpoint: typed })}>
          <Input ref={endpointInput} type="url" value={form.endpoint} onChange={event => change("endpoint", event.target.value)}
            placeholder={homeAssistant ? "https://home-assistant.example" : "wss://adapter.example/haku"}
            maxLength={2048} spellCheck={false} autoCapitalize="off" disabled={busy} required />
        </TestableAddress>
        {submitted && !validUrl ? <FieldError match>{homeAssistant ? "Enter an HTTP or HTTPS base URL." : "Enter a WS or WSS endpoint."}</FieldError>
          : <FieldDescription>{homeAssistant
            ? "Use HTTPS, or plain HTTP with an IP address on your private network such as http://192.168.1.20:8123."
            : "Use WSS unless the server allows this private adapter host."}</FieldDescription>}
      </Field>
      {signingIn ? <Field>
        <FieldLabel>Sign-in</FieldLabel>
        <FieldDescription>{!needsSignIn
          ? "Signed in with Home Assistant. A new address signs in again there, because Haku never sends a saved sign-in to a different address."
          : "You’ll sign in on your Home Assistant at this address, then come back here. This browser needs to reach it."}</FieldDescription>
        <Button type="button" variant="link" size="sm" className="h-auto justify-self-start px-0" disabled={busy}
          onClick={() => { setMethod("token"); signIn.reset() }}>Use a long-lived access token instead</Button>
      </Field> : <Field invalid={submitted && !validToken}>
        <FieldLabel>{tokenLabel}{!tokenRequired && <span className="text-haku-secondary"> (optional)</span>}</FieldLabel>
        <Input ref={tokenInput} type="password" value={form.token} onChange={event => change("token", event.target.value)}
          autoComplete="off" maxLength={4096} disabled={busy} required={tokenRequired} />
        {submitted && !validToken ? <FieldError match>{moved ? "Enter the token again to use a new address." : signedIn && !token ? "Enter a token to use instead of the sign-in." : "Enter a valid token."}</FieldError>
          : <FieldDescription>{moved
            ? "Haku never sends a saved token to a different address, so enter it again."
            : signedIn ? "Enter a token to use it instead of the Home Assistant sign-in, which Haku then ends."
            : "Leave this empty to keep the saved token, or enter a new one to replace it."}</FieldDescription>}
        {homeAssistant && <Button type="button" variant="link" size="sm" className="h-auto justify-self-start px-0" disabled={busy}
          onClick={() => { setMethod("sign-in"); save.reset() }}>Sign in with Home Assistant instead</Button>}
      </Field>}
      </>}
      <AdapterSettingsFields declared={declared} values={values} saved={saved} moved={moved} submitted={submitted} disabled={busy} extension={linked}
        onChange={(key, value) => { setSettings({ ...values, [key]: value }); save.reset() }} />
      {(save.isError || signIn.isError) && <Alert variant="error" role="alert">
        <StudioIcon icon={AlertCircleIcon} aria-hidden /><AlertTitle>{problemMessage(save.error ?? signIn.error, "edit-connection")}</AlertTitle>
      </Alert>}
    </form>
  </ResponsiveOverlay>
}
