import { AlertCircleIcon } from "@hugeicons/core-free-icons"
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

type EditableKind = "home-assistant" | "external"

/** Home Assistant and external adapter connections can be renamed and moved; JSON connectors edit through their extension. */
export const editableConnection = (integration: Integration): integration is Integration & { kind: EditableKind } =>
  integration.kind === "home-assistant" || integration.kind === "external"

/** The Owner-only endpoint. Integration summaries leave it out, so it has its own request. */
export const useIntegrationConnection = (integration: Integration) => useQuery({
  queryKey: integrationKeys.connection(integration.id),
  queryFn: ({ signal }) => studioApi.integrationConnection(integration.id, signal),
  enabled: editableConnection(integration),
})

export function IntegrationAddressRow({ integration }: { integration: Integration }) {
  const connection = useIntegrationConnection(integration)
  if (!editableConnection(integration) || connection.data?.endpoint.startsWith("haku-runtime://")) return null
  return <DetailRow label={integration.kind === "home-assistant" ? "Base URL" : "Adapter endpoint"} mono>
    {connection.data?.endpoint ?? (connection.isError ? "Unavailable" : "Loading…")}
  </DetailRow>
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
  const runtime = endpoint.startsWith("haku-runtime://")
  const client = useQueryClient()
  const formId = useId()
  const nameInput = useRef<HTMLInputElement>(null)
  const endpointInput = useRef<HTMLInputElement>(null)
  const tokenInput = useRef<HTMLInputElement>(null)
  const pending = useRef(false)
  const [form, setForm] = useState({ name: integration.name, endpoint, token: "" })
  const [submitted, setSubmitted] = useState(false)
  // The linked extension's adapter settings: plain ones start with their saved values, secrets start empty.
  const saved = useIntegrationConnection(integration).data?.settings
  const linked = (useInstalledExtensions().data ?? []).find(item => item.id === integration.extensionId)
  const declared = linked?.manifest.adapter?.settings ?? []
  const [settings, setSettings] = useState<Record<string, string> | null>(null)
  const values = settings ?? savedAdapterValues(saved)
  const settingsChanged = settings !== null && declared.some(setting => (settings[setting.key] ?? "").trim() !== (savedAdapterValues(saved)[setting.key] ?? ""))
  const name = form.name.trim()
  const address = form.endpoint.trim()
  const token = form.token.trim()
  const moved = address !== endpoint
  const validName = Boolean(name) && !/[\p{Cc}\p{Cs}]/u.test(name)
  const validUrl = runtime || validEndpoint(address, homeAssistant)
  const validToken = token ? !/[\p{Cc}\p{Cs}]/u.test(token) : !moved
  const unchanged = name === integration.name && !moved && !token && !settingsChanged
  const reconnects = moved || Boolean(token) || settingsChanged
  const save = useMutation({
    gcTime: 0,
    mutationFn: () => studioApi.updateIntegration(integration.id, {
      kind: integration.kind, name, endpoint: address, ...(token ? { credential: token } : {}),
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
    if (unchanged) return onOpenChange(false)
    pending.current = true
    try {
      await save.mutateAsync()
    } catch {
      // The dialog renders the server error so the Owner can retry.
    } finally {
      pending.current = false
    }
  }

  const tokenLabel = homeAssistant ? "Long-lived access token" : "Adapter token"
  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={next => { if (!pending.current) onOpenChange(next) }}
    onOpenChangeComplete={next => { if (!next) onDismissed() }} finalFocus={finalFocus}
    initialFocus={phone ? undefined : nameInput}
    title="Edit connection"
    description={runtime ? "Rename this connection or change the extension’s settings." : homeAssistant
      ? "Point Haku at the same Home Assistant server at a new address. Its widgets keep their devices."
      : "Point Haku at the same adapter at a new address. Its widgets keep their resources."}
    footer={<>
      <Button variant="ghost" disabled={save.isPending} onClick={() => onOpenChange(false)}>Cancel</Button>
      <Button variant="jade" type="submit" form={formId} loading={save.isPending}>{reconnects ? "Test and save" : "Save"}</Button>
    </>}>
    <form id={formId} noValidate onSubmit={event => void submit(event)} className="grid gap-4">
      <Field invalid={submitted && !validName}>
        <FieldLabel>Name</FieldLabel>
        <Input ref={nameInput} value={form.name} onChange={event => change("name", event.target.value)} maxLength={120}
          disabled={save.isPending} required />
        {submitted && !validName && <FieldError match>Enter a connection name.</FieldError>}
      </Field>
      {!runtime && <>
      <Field invalid={submitted && !validUrl}>
        <FieldLabel>{homeAssistant ? "Base URL" : "Adapter endpoint"}</FieldLabel>
        <TestableAddress label={homeAssistant ? "Base URL" : "Adapter endpoint"} value={form.endpoint} disabled={save.isPending}
          run={typed => studioApi.testIntegrationAddress({ kind: homeAssistant ? "home-assistant" : "external", endpoint: typed })}>
          <Input ref={endpointInput} type="url" value={form.endpoint} onChange={event => change("endpoint", event.target.value)}
            placeholder={homeAssistant ? "https://home-assistant.example" : "wss://adapter.example/haku"}
            maxLength={2048} spellCheck={false} autoCapitalize="off" disabled={save.isPending} required />
        </TestableAddress>
        {submitted && !validUrl ? <FieldError match>{homeAssistant ? "Enter an HTTP or HTTPS base URL." : "Enter a WS or WSS endpoint."}</FieldError>
          : <FieldDescription>{homeAssistant
            ? "Use HTTPS, or plain HTTP with an IP address on your private network such as http://192.168.1.20:8123."
            : "Use WSS unless the server allows this private adapter host."}</FieldDescription>}
      </Field>
      <Field invalid={submitted && !validToken}>
        <FieldLabel>{tokenLabel}{!moved && <span className="text-haku-secondary"> (optional)</span>}</FieldLabel>
        <Input ref={tokenInput} type="password" value={form.token} onChange={event => change("token", event.target.value)}
          autoComplete="off" maxLength={4096} disabled={save.isPending} required={moved} />
        {submitted && !validToken ? <FieldError match>{moved ? "Enter the token again to use a new address." : "Enter a valid token."}</FieldError>
          : <FieldDescription>{moved
            ? "Haku never sends a saved token to a different address, so enter it again."
            : "Leave this empty to keep the saved token, or enter a new one to replace it."}</FieldDescription>}
      </Field>
      </>}
      <AdapterSettingsFields declared={declared} values={values} saved={saved} moved={moved} submitted={submitted} disabled={save.isPending} extension={linked}
        onChange={(key, value) => { setSettings({ ...values, [key]: value }); save.reset() }} />
      {save.isError && <Alert variant="error" role="alert">
        <StudioIcon icon={AlertCircleIcon} aria-hidden /><AlertTitle>{problemMessage(save.error, "edit-connection")}</AlertTitle>
      </Alert>}
    </form>
  </ResponsiveOverlay>
}
