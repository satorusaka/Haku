// An API key as a connection's sign-in (HAK-540): where to create one, why one was refused, and replacing it.
import { ArrowUpRight01Icon } from "@hugeicons/core-free-icons"
import { useId, useRef, useState, type FormEvent } from "react"
import { apiKeyPage } from "@haku/contracts"
import type { Integration, IntegrationProvider } from "@/api/client"
import { RequestError } from "@haku/browser"
import { problemMessage } from "@/api/errors"
import { StudioIcon } from "@/components/haku/icon"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { Button } from "@/components/ui/button"
import { Field, FieldError, FieldLabel } from "@/components/ui/field"
import { Input } from "@/components/ui/input"
import { useSaveIntegrationSettings } from "./data"

type Provider = Pick<IntegrationProvider, "title" | "apiKey">

/** Why the service refused the key just sent, or undefined for any other outcome. */
export function apiKeyRefusal(error: unknown, provider: Provider) {
  if (!provider.apiKey || !(error instanceof RequestError) || error.problem.testResult !== "invalidCredentials") return undefined
  return error.problem.testMessage ?? `${provider.title} didn’t accept this key.`
}

/** A link to the page that creates a key. It shows once the address that page is on is filled in. */
export function CreateKeyLink({ provider, values }: { provider: Provider; values: Record<string, string> }) {
  const page = apiKeyPage(provider.apiKey?.create ?? null, values)
  if (!page) return null
  return <a href={page} target="_blank" rel="noreferrer" className="inline-flex w-fit items-center gap-1 text-sm underline underline-offset-2">
    Create a key in {provider.title}<StudioIcon icon={ArrowUpRight01Icon} aria-hidden className="size-3.5" />
  </a>
}

/** Asks for a new key and saves it at once: Haku tries it first and keeps the old one when it is refused. */
export function ApiKeyDialog({ integration, provider, values, isSet = true, changes = {}, phone, open, onOpenChange, onSaved, finalFocus }: {
  integration: Integration
  provider: IntegrationProvider
  /** The plain settings as the Owner has them on screen, for the page that creates a key. */
  values: Record<string, string>
  /** Whether there is a key to replace. An optional one may not be filled in yet. */
  isSet?: boolean
  /** Unsaved addresses to save with the key, so it is tried where it will be used. */
  changes?: Record<string, string>
  phone: boolean
  open: boolean
  onOpenChange: (open: boolean) => void
  onSaved?: () => void
  finalFocus: () => HTMLElement | null
}) {
  const formId = useId()
  const input = useRef<HTMLInputElement>(null)
  const [typed, setTyped] = useState("")
  const save = useSaveIntegrationSettings(integration.id)
  const setting = provider.settings.find(item => item.key === provider.apiKey?.setting)
  if (!setting) return null
  const key = typed.trim()
  const problem = save.isError ? apiKeyRefusal(save.error, provider) ?? problemMessage(save.error) : undefined

  function submit(event: FormEvent) {
    event.preventDefault()
    if (!key || save.isPending) return
    save.mutate({ ...changes, [setting!.key]: key }, {
      onSuccess: () => { onSaved?.(); onOpenChange(false) },
      onError: () => input.current?.focus(),
    })
  }

  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={next => { if (!save.isPending) onOpenChange(next) }}
    onOpenChangeComplete={next => { if (!next) { setTyped(""); save.reset() } }} title={isSet ? "Replace key" : "Add key"} description={setting.help ?? ""}
    initialFocus={input} finalFocus={finalFocus}
    footer={<>
      <Button variant="ghost" disabled={save.isPending} onClick={() => onOpenChange(false)}>Cancel</Button>
      <Button type="submit" form={formId} disabled={!key} loading={save.isPending}>{isSet ? "Replace key" : "Add key"}</Button>
    </>}>
    <form id={formId} onSubmit={submit} noValidate>
      <Field invalid={Boolean(problem)}>
        <FieldLabel>{setting.label}</FieldLabel>
        <Input ref={input} type="password" autoComplete="off" value={typed} maxLength={setting.maxLength} readOnly={save.isPending}
          onChange={event => { setTyped(event.target.value); save.reset() }} />
        {problem && <FieldError match>{problem}</FieldError>}
        <CreateKeyLink provider={provider} values={values} />
      </Field>
    </form>
  </ResponsiveOverlay>
}
