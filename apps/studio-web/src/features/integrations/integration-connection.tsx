import { AlertCircleIcon, ArrowUpRight01Icon } from "@hugeicons/core-free-icons"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useId, useRef, useState, type FormEvent } from "react"
import { studioApi, type Integration, type IntegrationProvider } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { DetailRow } from "@/components/haku/detail-section"
import { StudioIcon } from "@/components/haku/icon"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { Alert, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { validBaseUrl } from "./add-integration"
import { TestableAddress } from "./connection-settings"
import { integrationKeys, refreshIntegrations } from "./data"
import { useAddressSignIn } from "./address-sign-in"

/** The Owner-only endpoint. Integration summaries leave it out, so it has its own request. */
export const useIntegrationConnection = (integration: Integration) => useQuery({
  queryKey: integrationKeys.connection(integration.id),
  queryFn: ({ signal }) => studioApi.integrationConnection(integration.id, signal),
})

export function IntegrationAddressRow({ integration, provider }: { integration: Integration; provider: IntegrationProvider | undefined }) {
  const connection = useIntegrationConnection(integration)
  // A provider that runs on the Haku server has no address of its own.
  if (!provider?.address) return null
  return <>
    <DetailRow label="Address" mono>
      {connection.data ? connection.data.endpoint || "Not set" : (connection.isError ? "Unavailable" : "Loading…")}
    </DetailRow>
    {connection.data?.signedIn !== undefined && <DetailRow label="Sign-in">
      {connection.data.signedIn ? `Signed in with ${provider.title}` : provider.token?.label ?? "Token"}
    </DetailRow>}
  </>
}

/**
 * Edit a connection: its name and, for a provider at an address, that address and, optionally, its token. A name-only change
 * keeps the live connection. A new address is tested again and needs the token, because Haku never sends a
 * saved token to a different address. The provider must stay the same, so bound widgets keep their resources.
 */
export function EditIntegrationConnection({ integration, provider, endpoint, phone, open, onOpenChange, onDone, onDismissed, finalFocus }: {
  integration: Integration
  provider: IntegrationProvider
  endpoint: string
  phone: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  onDone: (message: string) => void
  onDismissed: () => void
  finalFocus: () => HTMLElement | false | null
}) {
  // Without an address (extension code on this server), only the name changes here.
  const { address: addressed, title } = provider
  const client = useQueryClient()
  const formId = useId()
  const nameInput = useRef<HTMLInputElement>(null)
  const endpointInput = useRef<HTMLInputElement>(null)
  const tokenInput = useRef<HTMLInputElement>(null)
  const pending = useRef(false)
  const [form, setForm] = useState({ name: integration.name, endpoint, token: "" })
  const [submitted, setSubmitted] = useState(false)
  const current = useIntegrationConnection(integration).data
  // Sign in on the provider's page, or a token, starting with the one it uses now.
  const signedIn = provider.signsInAtAddress && current?.signedIn === true
  const [method, setMethod] = useState<"sign-in" | "token">(signedIn ? "sign-in" : "token")
  const signingIn = provider.signsInAtAddress && method === "sign-in"
  const signIn = useAddressSignIn()
  const name = form.name.trim()
  const address = form.endpoint.trim()
  const token = form.token.trim()
  const moved = address !== endpoint
  const validName = Boolean(name) && !/[\p{Cc}\p{Cs}]/u.test(name)
  const validUrl = !addressed || validBaseUrl(address)
  // Leaving a sign-in for a token needs the token.
  const tokenRequired = moved || signedIn
  const validToken = signingIn || (token ? !/[\p{Cc}\p{Cs}]/u.test(token) : !tokenRequired)
  // A new address, or a switch from a token, signs in on the provider's own page; a rename alone saves here.
  const needsSignIn = signingIn && (moved || !signedIn)
  const unchanged = name === integration.name && !moved && !(token && !signingIn)
  const reconnects = moved || Boolean(token)
  const save = useMutation({
    gcTime: 0,
    mutationFn: () => studioApi.updateIntegration(integration.id, {
      kind: integration.kind, name, endpoint: address, ...(token && !signingIn ? { credential: token } : {}),
    }),
    onSuccess: async result => {
      await client.cancelQueries({ queryKey: integrationKeys.list })
      client.setQueryData(integrationKeys.detail(integration.id), result)
      client.setQueryData<Integration[]>(integrationKeys.list, current => current?.map(item => item.id === result.id ? result : item))
      void client.invalidateQueries({ queryKey: integrationKeys.connection(integration.id) })
      void client.invalidateQueries({ queryKey: integrationKeys.detail(integration.id) })
      void refreshIntegrations(client)
      setForm(current => ({ ...current, token: "" }))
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
    if (unchanged && !needsSignIn) return onOpenChange(false)
    pending.current = true
    try {
      if (needsSignIn) {
        await signIn.mutateAsync({ provider: provider.id, endpoint: address, name, integrationId: integration.id, allowDeviceControl: integration.allowDeviceControl })
      } else await save.mutateAsync()
    } catch {
      // The dialog renders the server error so the Owner can retry.
    } finally {
      pending.current = false
    }
  }

  const busy = save.isPending || signIn.isPending || signIn.isSuccess
  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={next => { if (!pending.current) onOpenChange(next) }}
    onOpenChangeComplete={next => { if (!next) onDismissed() }} finalFocus={finalFocus}
    initialFocus={phone ? undefined : nameInput}
    title="Edit connection"
    description={addressed ? `Rename it, or move it to the same ${title} at a new address.` : "Rename this connection."}
    footer={<>
      <Button variant="ghost" disabled={busy} onClick={() => onOpenChange(false)}>Cancel</Button>
      {needsSignIn
        ? <Button variant="jade" type="submit" form={formId} loading={busy}>Sign in with {title}<StudioIcon icon={ArrowUpRight01Icon} /></Button>
        : <Button variant="jade" type="submit" form={formId} loading={busy}>{reconnects ? "Test and save" : "Save"}</Button>}
    </>}>
    <form id={formId} noValidate onSubmit={event => void submit(event)} className="grid gap-4">
      <Field invalid={submitted && !validName}>
        <FieldLabel>Name</FieldLabel>
        <Input ref={nameInput} value={form.name} onChange={event => change("name", event.target.value)} maxLength={120}
          disabled={busy} required />
        {submitted && !validName && <FieldError match>Enter a connection name.</FieldError>}
      </Field>
      {addressed && <>
      <Field invalid={submitted && !validUrl}>
        <FieldLabel>Address</FieldLabel>
        <TestableAddress label="Address" value={form.endpoint} disabled={busy}
          run={typed => studioApi.testProviderAddress(provider, typed)}>
          <Input ref={endpointInput} type="url" value={form.endpoint} onChange={event => change("endpoint", event.target.value)}
            placeholder={addressed.placeholder}
            maxLength={2048} spellCheck={false} autoCapitalize="off" disabled={busy} required />
        </TestableAddress>
        {submitted && !validUrl && <FieldError match>Enter an address that starts with http:// or https://.</FieldError>}
      </Field>
      {signingIn ? <Field>
        <FieldLabel>Sign-in</FieldLabel>
        <FieldDescription>{!needsSignIn
          ? `Signed in with ${title}. A new address signs in again.`
          : `You’ll sign in on your ${title}, then come back here.`}</FieldDescription>
        {provider.token && <Button type="button" variant="link" size="sm" className="h-auto justify-self-start px-0" disabled={busy}
          onClick={() => { setMethod("token"); signIn.reset() }}>Use an access token instead</Button>}
      </Field> : <Field invalid={submitted && !validToken}>
        <FieldLabel>{provider.token?.label ?? "Token"}{!tokenRequired && <span className="text-haku-secondary"> (optional)</span>}</FieldLabel>
        <Input ref={tokenInput} type="password" value={form.token} onChange={event => change("token", event.target.value)}
          autoComplete="off" maxLength={4096} disabled={busy} required={tokenRequired} />
        {submitted && !validToken ? <FieldError match>{moved && endpoint ? "Enter the token again to use a new address." : signedIn && !token ? "Enter a token to use instead of the sign-in." : "Enter a valid token."}</FieldError>
          : <FieldDescription>{!endpoint ? provider.token?.help : moved
            ? "Haku never sends a saved token to a different address, so enter it again."
            : signedIn ? `Enter a token to use it instead of the ${title} sign-in, which Haku then ends.`
            : "Leave this empty to keep the saved token, or enter a new one to replace it."}</FieldDescription>}
        {provider.signsInAtAddress && <Button type="button" variant="link" size="sm" className="h-auto justify-self-start px-0" disabled={busy}
          onClick={() => { setMethod("sign-in"); save.reset() }}>Sign in with {title} instead</Button>}
      </Field>}
      </>}
      {(save.isError || signIn.isError) && <Alert variant="error" role="alert">
        <StudioIcon icon={AlertCircleIcon} aria-hidden /><AlertTitle>{problemMessage(save.error ?? signIn.error, "edit-connection")}</AlertTitle>
      </Alert>}
    </form>
  </ResponsiveOverlay>
}
