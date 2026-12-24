import { useEffect, useId, useRef, useState } from "react"
import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Link, useNavigate, useParams, useSearchParams } from "react-router"
import { ArrowRight02Icon, Plug01Icon, ReloadIcon } from "@hugeicons/core-free-icons"
import type { V1IntegrationReplacementPlan } from "@haku/contracts"
import { studioApi, type Integration } from "@/api/client"
import { isNotFound, problemMessage } from "@/api/errors"
import { EmptyState } from "@/components/haku/empty-state"
import { StudioIcon } from "@/components/haku/icon"
import { ParentCrumb } from "@/components/haku/parent-crumb"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { SettingsSection, SettingsSelectRow } from "@/components/haku/settings-card"
import { Alert } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Combobox, ComboboxEmpty, ComboboxInput, ComboboxItem, ComboboxList, ComboboxPopup, ComboboxStatus } from "@/components/ui/combobox"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Spinner } from "@/components/ui/spinner"
import { Switch } from "@/components/ui/switch"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { LiveShell } from "@/features/live-shell"
import { StatusBadge } from "@/shell/status-badge"
import { useMediaQuery } from "@/shell/use-media-query"
import { useIntegration, useIntegrationReplacement, useIntegrations } from "./data"
import { columnLabel, tableBodyClasses, tableClasses, tableHeadClasses } from "./integration-state"
import { candidatesFor, choiceFor, displayChanges, plural, standingOf, typeOf, usedBy, usesOf, type Picks, type Standing } from "./replacement-choices"
import type { Replaced } from "./replaced-notice"

type Plan = V1IntegrationReplacementPlan
type Resource = Plan["resources"][number]

/** Replace one integration with another across displays (HAK-518): pick it, check the matches, then replace. */
export default function ReplaceIntegration() {
  const { integrationId = "" } = useParams()
  // Malformed IDs never reach the Owner API.
  if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(integrationId)) return <Unavailable />
  return <Load key={integrationId} id={integrationId} />
}

const connectedParent = { label: "Connected", to: "/integrations" }
const Unavailable = () => <LiveShell section="integrations" page="connected" parent={connectedParent} title="Replace" detail>
  <EmptyState icon={<StudioIcon icon={Plug01Icon} />} title="Integration unavailable" description="This connection may have been retired."
    action={<Button variant="outline" render={<Link to="/integrations" />}>Back to Connected</Button>} />
</LiveShell>

function Load({ id }: { id: string }) {
  const integration = useIntegration(id)
  const others = useIntegrations()
  const error = integration.error ?? others.error
  if (isNotFound(integration.error)) return <Unavailable />
  if (integration.data && others.data) return <Replace integration={integration.data} others={others.data.filter(item => item.id !== id)} />
  return <LiveShell section="integrations" page="connected" parent={connectedParent} title="Replace" detail>
    {error ? <EmptyState icon={<StudioIcon icon={Plug01Icon} />} title="Couldn’t load this integration" description={problemMessage(error)}
      action={<Button variant="outline" onClick={() => { void integration.refetch(); void others.refetch() }}><StudioIcon icon={ReloadIcon} />Try again</Button>} />
      : <p role="status" className="flex items-center gap-2 px-4 py-6 sm:px-6 lg:px-10"><Spinner />Loading integration…</p>}
  </LiveShell>
}

function Replace({ integration, others }: { integration: Integration; others: Integration[] }) {
  const phone = useMediaQuery("(width < 768px)")
  const desktop = useMediaQuery("(min-width: 1024px)")
  const [params, setParams] = useSearchParams()
  const target = others.find(item => item.id === params.get("with")) ?? null
  const plan = useIntegrationReplacement(integration.id, target?.id ?? null)
  const [picks, setPicks] = useState<Picks>({})
  const [open, setOpen] = useState(false)
  const review = useRef<HTMLButtonElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => { heading.current?.focus() }, [])
  const matching = plan.isPlaceholderData || plan.isPending
  const ready = Boolean(target && plan.data && !matching && plan.data.resources.some(resource => choiceFor(resource, picks)))
  const back = `/integrations/${integration.id}`
  const actions = <>
    <Button variant="ghost" render={<Link to={back} />}>Cancel</Button>
    <Button ref={review} variant="jade" className="max-md:flex-1" disabled={!ready} onClick={() => setOpen(true)}>Review<StudioIcon icon={ArrowRight02Icon} /></Button>
  </>
  const unused = plan.data && !plan.data.resources.length
  const summary = plan.data && usedBy(plan.data)

  return <LiveShell section="integrations" page="connected" parent={connectedParent} title={`Replace ${integration.name}`} detail>
    <header className="px-4 pt-4 pb-6 sm:px-6 lg:px-10 lg:pt-7">
      {!desktop && <ParentCrumb to={back} label={integration.name} />}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 ref={heading} tabIndex={-1} className="wrap-anywhere text-2xl leading-8 font-normal outline-none">Replace {integration.name}</h1>
          {summary && <p className="mt-2 text-sm text-haku-secondary">Used by {summary.toLowerCase()}</p>}
        </div>
        {!phone && !unused && others.length > 0 && <div className="flex gap-2">{actions}</div>}
      </div>
    </header>
    {plan.isError ? <EmptyState icon={<StudioIcon icon={Plug01Icon} />} title="Couldn’t compare the integrations" description={problemMessage(plan.error)}
      action={<Button variant="outline" onClick={() => void plan.refetch()}><StudioIcon icon={ReloadIcon} />Try again</Button>} />
    : !plan.data ? <p role="status" className="flex items-center gap-2 px-4 py-6 sm:px-6 lg:px-10"><Spinner />Finding what uses it…</p>
    : unused ? <EmptyState icon={<StudioIcon icon={Plug01Icon} />} title="Nothing uses this integration" description="There’s nothing to replace. You can retire it."
      action={<Button variant="outline" render={<Link to={back} />}>Back to {integration.name}</Button>} />
    : !others.length ? <EmptyState icon={<StudioIcon icon={Plug01Icon} />} title="Add the new integration first" description="Then come back to move widgets to it."
      action={<Button variant="outline" render={<Link to="/integrations/new" />}>Add integration</Button>} />
    : <>
      <div className="grid gap-6 px-4 pb-28 sm:px-6 md:pb-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:px-10">
        <div className="grid min-w-0 content-start gap-6 lg:col-start-2 lg:row-start-1">
          <SettingsSection title="Replace with">
            <SettingsSelectRow icon={Plug01Icon} label="Integration" value={target?.id ?? null} placeholder="Choose…"
              items={others.map(item => ({ value: item.id, label: item.name }))}
              onChange={next => { setPicks({}); setParams({ with: next }, { replace: true }) }} />
          </SettingsSection>
          {desktop && <Displays plan={plan.data} />}
        </div>
        <Resources plan={plan.data} picks={picks} target={target} matching={matching} phone={phone}
          onPick={(id, to) => setPicks(current => ({ ...current, [id]: to }))} />
        {!desktop && <Displays plan={plan.data} />}
      </div>
      {phone && <div className="fixed inset-x-0 bottom-0 z-10 flex justify-end gap-2 border-t border-haku-divider-subtle bg-background p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{actions}</div>}
      {target && ready && <Confirm integration={integration} target={target} plan={plan.data} picks={picks} phone={phone} open={open} onOpenChange={setOpen}
        finalFocus={() => review.current} />}
    </>}
  </LiveShell>
}

const badges: Record<Standing["state"], React.ReactNode> = {
  match: <StatusBadge tone="positive">Match</StatusBadge>, check: <StatusBadge tone="warning">Check</StatusBadge>,
  chosen: <StatusBadge tone="info">Chosen</StatusBadge>, none: <StatusBadge>No match</StatusBadge>,
}

function Resources({ plan, picks, target, matching, phone, onPick }: {
  plan: Plan; picks: Picks; target: Integration | null; matching: boolean; phone: boolean; onPick: (id: string, to: string | null) => void
}) {
  const badge = (resource: Resource) => {
    if (!target || matching) return null
    const { state } = standingOf(resource, picks)
    // Keeping a resource that has a match is a choice, not a missing match.
    return state === "none" && resource.match ? <StatusBadge>Kept</StatusBadge> : badges[state]
  }
  const picker = (resource: Resource) => <Picker plan={plan} resource={resource} picks={picks} disabled={!target || matching} onPick={onPick} />
  return <section aria-label="Resources in use" className="min-w-0 lg:col-start-1 lg:row-start-1">
    <h2 className={`mb-2 ${columnLabel}`}>Resources in use · {plan.resources.length}</h2>
    {phone ? <ul className="divide-y divide-haku-divider-subtle rounded-xl border border-haku-divider-subtle bg-card">
      {plan.resources.map(resource => <li key={resource.id} className="px-3.5 py-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 wrap-anywhere"><p>{resource.label}</p>
            <p className="text-xs text-haku-secondary">{[typeOf(resource), usesOf(resource)].filter(Boolean).join(" · ")}</p></div>
          {badge(resource)}
        </div>
        {picker(resource)}
      </li>)}
    </ul> : <div className="overflow-hidden rounded-xl border border-haku-divider-subtle bg-card">
      <Table className={`${tableClasses} border-t-0`}>
        <TableHeader className={tableHeadClasses}><TableRow>
          <TableHead scope="col" className={`ps-4 ${columnLabel}`}>Now</TableHead>
          <TableHead scope="col" className={columnLabel}>Used by</TableHead>
          <TableHead scope="col" className={columnLabel}>Replacement</TableHead>
          <TableHead scope="col" className={`w-28 pe-4 text-end ${columnLabel}`}>Match</TableHead>
        </TableRow></TableHeader>
        <TableBody className={`${tableBodyClasses} [&_tr:last-child_td]:border-b-0`}>
          {plan.resources.map(resource => <TableRow key={resource.id}>
            <TableCell className="wrap-anywhere ps-4 whitespace-normal"><p>{resource.label}</p><p className="text-xs text-haku-secondary">{typeOf(resource)}</p></TableCell>
            <TableCell className="whitespace-normal text-haku-secondary">{usesOf(resource)}</TableCell>
            <TableCell className="w-72">{picker(resource)}</TableCell>
            <TableCell className="pe-4 text-end">{badge(resource)}</TableCell>
          </TableRow>)}
        </TableBody>
      </Table>
    </div>}
  </section>
}

const pickerLimit = 100
type Candidate = Plan["candidates"][number]

function Picker({ plan, resource, picks, disabled, onPick }: {
  plan: Plan; resource: Resource; picks: Picks; disabled: boolean; onPick: (id: string, to: string | null) => void
}) {
  const noteId = useId()
  const items = candidatesFor(plan, resource)
  const choice = choiceFor(resource, picks)
  const selected = items.find(item => item.id === choice) ?? null
  const { note } = standingOf(resource, picks)
  return <div className="grid gap-1 py-2">
    <Combobox<Candidate | null> items={items} value={selected} limit={pickerLimit} disabled={disabled || !items.length}
      itemToStringLabel={item => item?.label ?? ""} isItemEqualToValue={(item, value) => item?.id === value?.id}
      onValueChange={item => onPick(resource.id, item?.id ?? null)}>
      <ComboboxInput size="sm" aria-label={`Replacement for ${resource.label}`} aria-describedby={note && !disabled ? noteId : undefined}
        placeholder={disabled ? "" : items.length ? "Keep old resource" : "Nothing suitable"} showClear={Boolean(selected)} clearProps={{ "aria-label": `Keep ${resource.label}` }} />
      <ComboboxPopup className="w-(--anchor-width)">
        <ComboboxEmpty>No resources match.</ComboboxEmpty>
        <ComboboxList>{(item: Candidate) => <ComboboxItem key={item.id} value={item}>
          <span className="block truncate" title={item.label}>{item.label}</span>
        </ComboboxItem>}</ComboboxList>
        {items.length > pickerLimit && <ComboboxStatus>Showing up to {pickerLimit} of {items.length}. Type to narrow the list.</ComboboxStatus>}
      </ComboboxPopup>
    </Combobox>
    {note && !disabled && <p id={noteId} className="text-xs whitespace-normal text-haku-secondary">{note}</p>}
  </div>
}

function Displays({ plan }: { plan: Plan }) {
  if (!plan.displays.length) return null
  return <SettingsSection title="Displays" caption={String(plan.displays.length)}>
    {plan.displays.map(display => <div key={display.id} className="flex min-h-11 items-center justify-between gap-3 px-3.5 py-2">
      <p className="min-w-0 wrap-anywhere">{display.name}</p>
      <p className="shrink-0 text-end text-xs text-haku-secondary">{plural(display.widgets.length, "widget")}{display.unpublishedEdits ? " · unpublished edits" : display.published ? "" : " · not published"}</p>
    </div>)}
  </SettingsSection>
}

function Confirm({ integration, target, plan, picks, phone, open, onOpenChange, finalFocus }: {
  integration: Integration; target: Integration; plan: Plan; picks: Picks; phone: boolean
  open: boolean; onOpenChange: (open: boolean) => void; finalFocus: () => HTMLElement | null
}) {
  const client = useQueryClient()
  const navigate = useNavigate()
  const [retire, setRetire] = useState(false)
  const changes = displayChanges(plan, picks)
  const left = plan.resources.filter(resource => !choiceFor(resource, picks))
  const retiring = retire && !left.length
  const replace = useMutation({
    gcTime: 0,
    mutationFn: async (): Promise<Replaced> => {
      const result = await studioApi.replaceIntegration(integration.id, target.id, plan.resources.flatMap(resource => {
        const to = choiceFor(resource, picks)
        return to ? [{ from: resource.id, to }] : []
      }))
      if (!retiring) return { from: integration.name, result, retired: "no" }
      // The widgets have moved either way, so a refused retirement is only reported.
      const retired = result.keptDisplays.length ? "failed" as const
        : await studioApi.retireIntegration(integration.id).then(() => "yes" as const, () => "failed" as const)
      return { from: integration.name, result, retired }
    },
    onSuccess: replaced => {
      navigate(`/integrations/${target.id}`, { replace: true, state: { replaced } })
      if (replaced.retired === "yes") client.removeQueries({ queryKey: ["integrations", integration.id] })
      // Displays, drafts, defaults and both catalogs may have changed.
      void client.invalidateQueries()
    },
  })
  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={next => { if (!replace.isPending) onOpenChange(next) }}
    onOpenChangeComplete={next => { if (!next) replace.reset() }} finalFocus={finalFocus}
    title={changes.length ? `Replace on ${plural(changes.length, "display")}?` : "Replace household defaults?"} description="Paired displays change right away."
    footer={<>
      <Button variant="ghost" disabled={replace.isPending} onClick={() => onOpenChange(false)}>Back</Button>
      <Button variant="jade" loading={replace.isPending} onClick={() => replace.mutate()}>{retiring ? "Replace and retire" : "Replace"}</Button>
    </>}>
    <div className="grid gap-4">
      {changes.length > 0 && <ul aria-label="Displays that change" className="divide-y divide-haku-divider-subtle rounded-xl border border-haku-divider-subtle">
        {changes.map(display => <li key={display.id} className="flex justify-between gap-3 px-3.5 py-2.5">
          <span className="min-w-0 wrap-anywhere">{display.name}</span>
          <span className="shrink-0 text-haku-secondary">{plural(display.moved, "widget")}{display.kept ? `, ${display.kept} kept` : ""}</span>
        </li>)}
      </ul>}
      <Field>
        <FieldLabel className="flex w-full justify-between gap-3">Retire {integration.name}
          <Switch checked={retiring} onCheckedChange={setRetire} disabled={left.length > 0 || replace.isPending} />
        </FieldLabel>
        <FieldDescription>{left.length === 1 ? `${left[0]!.label} still uses it. Pick a replacement or remove its widgets first.`
          : left.length ? `${left.length} resources are still in use. Pick replacements or remove their widgets first.`
          : "Retiring can’t be undone."}</FieldDescription>
      </Field>
      {replace.isError && <Alert variant="error" role="alert">{problemMessage(replace.error)}</Alert>}
    </div>
  </ResponsiveOverlay>
}
