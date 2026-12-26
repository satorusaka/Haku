import { ArrowRight01Icon, ReloadIcon } from "@hugeicons/core-free-icons"
import { Link } from "react-router"
import type { Integration, IntegrationProvider } from "@/api/client"
import { StudioIcon } from "@/components/haku/icon"
import { Button } from "@/components/ui/button"
import { Loading, TextSkeleton } from "@/components/haku/loading"
import { KindGridSkeleton, UsedOnSkeleton } from "@/features/skeletons/integrations"
import { useInstalledExtensions } from "@/features/extensions/data"
import { AccessSection } from "./access-section"
import { useIntegrationReplacement, useIntegrationResources } from "./data"
import { DeviceControlSwitch } from "./device-control"
import { useIntegrationConnection } from "./integration-connection"
import { sinceContact } from "./integration-state"
import { KindIcon } from "./kind-icon"
import { photosKind } from "./offer"
import { plural } from "./replacement-choices"
import { countKinds } from "./resource-kinds"
import { LogSection, RuntimeSide } from "./runtime-status"
import { Fact, Facts, MainSection, SectionHeading, SideSection } from "./side-section"

/** What the connection brings, where it is used, and what it may do; its facts in a column beside them. */
export function IntegrationOverview({ integration, provider, controllable, phone, empty, onOpenResources }: {
  integration: Integration
  provider: IntegrationProvider | undefined
  /** Whether it has anything displays could control. */
  controllable: boolean
  phone: boolean
  /** What a connection without resources says, when they come from a setting. */
  empty?: { title: string; action: string; onAction: () => void }
  /** Opens the Resources tab, at one kind or at all of them. */
  onOpenResources: (kind?: string) => void
}) {
  return <div className="grid lg:grid-cols-[minmax(0,1fr)_22rem]">
    <div className="min-w-0 divide-y divide-haku-divider-subtle border-haku-divider-subtle lg:border-e">
      <Resources integration={integration} photos={Boolean(provider?.photos)} empty={empty} onOpen={onOpenResources} />
      <UsedOn id={integration.id} />
      <AccessSection integration={integration} />
      <LogSection integration={integration} />
    </div>
    <aside className="border-haku-divider-subtle max-lg:border-t">
      <Connection integration={integration} provider={provider} />
      <SideSection title="Device control">
        {controllable ? <label className="flex items-center justify-between gap-3 text-sm">Allowed from displays<DeviceControlSwitch integration={integration} phone={phone} /></label>
          : <p className="text-sm text-haku-secondary">Read-only</p>}
      </SideSection>
      <RuntimeSide integration={integration} provider={provider} />
    </aside>
  </div>
}

const cell = "flex h-14 w-full items-center gap-3 px-4 text-start text-sm sm:px-6 sm:in-[li:nth-child(3n+1)]:lg:ps-10"

function Resources({ integration, photos, empty, onOpen }: {
  integration: Integration; photos: boolean; empty?: { title: string; action: string; onAction: () => void }; onOpen: (kind?: string) => void
}) {
  const catalog = useIntegrationResources(integration.id)
  const kinds = countKinds(catalog.data ?? [])
  return <section aria-label="Resources">
    <div className="px-4 pt-7 pb-4 sm:px-6 lg:px-10"><SectionHeading title="Resources"
      action={kinds.length > 0 && <Button variant="ghost" className="-me-2" onClick={() => onOpen()}>All resources<StudioIcon icon={ArrowRight01Icon} aria-hidden /></Button>} /></div>
    {catalog.isPending && !photos ? <Loading label="resources"><KindGridSkeleton /></Loading> : kinds.length || photos ? <ul className="grid overflow-hidden border-t border-haku-divider-subtle sm:grid-cols-3">
      {photos && <li className="-mb-px border-b border-haku-divider-subtle sm:not-nth-[3n]:border-e"><span className={cell}><KindIcon icon={photosKind.icon} />{photosKind.label}</span></li>}
      {kinds.map(kind => <li key={kind.id} className="-mb-px border-b border-haku-divider-subtle sm:not-nth-[3n]:border-e">
        <button type="button" onClick={() => onOpen(kind.id)} className={`${cell} outline-none transition-colors hover:bg-haku-raised focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset`}>
          <KindIcon icon={kind.icon} /><span className="min-w-0 flex-1 truncate">{kind.label}</span><span className="font-mono text-xs text-haku-secondary tabular-nums">{kind.count}</span>
        </button>
      </li>)}
    </ul> : <div className="flex flex-wrap items-center gap-3 px-4 pb-7 text-sm text-haku-secondary sm:px-6 lg:px-10">
      {catalog.isError ? <>Couldn’t load resources.<Button variant="outline" size="sm" onClick={() => void catalog.refetch()}><StudioIcon icon={ReloadIcon} aria-hidden />Try again</Button></>
        : empty ? <>{empty.title}<Button variant="outline" size="sm" onClick={empty.onAction}>{empty.action}</Button></> : "No resources yet"}
    </div>}
  </section>
}

function UsedOn({ id }: { id: string }) {
  const usage = useIntegrationReplacement(id, null)
  const { displays = [], photoDisplays = 0 } = usage.data ?? {}
  return <MainSection title="Used on">
    {displays.length > 0 && <ul className="mt-1 divide-y divide-haku-divider-subtle">{displays.map(display => <li key={display.id}>
      <Link to={`/displays/${display.id}`} className="group flex min-h-13 items-center gap-3 text-sm">
        <span className="min-w-0 truncate font-medium group-hover:underline">{display.name}</span>
        <span className="ms-auto shrink-0 text-haku-secondary">{plural(display.widgets.length, "widget")}</span>
        <StudioIcon icon={ArrowRight01Icon} aria-hidden className="size-4 shrink-0 text-haku-tertiary" />
      </Link>
    </li>)}</ul>}
    {photoDisplays > 0 && <p className="mt-2 text-sm text-haku-secondary">Photos behind the pages of {plural(photoDisplays, "display")}</p>}
    {usage.isPending ? <Loading label="displays"><UsedOnSkeleton /></Loading>
      : !displays.length && !photoDisplays && <p className="mt-1 text-sm text-haku-secondary">{usage.isError ? "Unavailable" : "Nothing yet"}</p>}
  </MainSection>
}

function Connection({ integration, provider }: { integration: Integration; provider: IntegrationProvider | undefined }) {
  const connection = useIntegrationConnection(integration)
  const { data } = connection
  const signIn = data?.signedIn !== undefined ? data.signedIn ? `Signed in with ${provider?.title}` : provider?.token?.label ?? "Token" : provider?.settings.some(setting => setting.key === provider.apiKey?.setting && setting.required) ? "API key" : null
  return <SideSection title="Connection"><Facts>
    {/* A provider that runs on the Haku server has no address of its own. */}
    {provider?.address && <Fact label="Address" mono>{data ? data.endpoint || "Not set" : connection.isError ? "Unavailable" : <TextSkeleton className="w-40" />}</Fact>}
    {signIn ? <Fact label="Sign-in">{signIn}</Fact> : provider?.address && connection.isPending && <Fact label="Sign-in"><TextSkeleton className="w-32" /></Fact>}
    <Fact label="Last contact">{sinceContact(integration.lastGoodAt)}</Fact>
    {integration.resourcesOmitted ? <Fact label="Left out">{`${integration.resourcesOmitted} over the 10,000-resource limit`}</Fact> : null}
    {provider?.credit && <Fact label="Data from"><a className="underline underline-offset-2" href={provider.credit.url} target="_blank" rel="noreferrer">{provider.credit.label}</a></Fact>}
    {integration.extensionId && provider && !provider.builtIn && <LinkedExtension id={integration.extensionId} />}
    {integration.rejectedReports ? <Fact label="Rejected">{`${integration.rejectedReports} reports that don’t match their capability, since the server started`}</Fact> : null}
  </Facts></SideSection>
}

/** The installed extension a connection runs. */
function LinkedExtension({ id }: { id: string }) {
  const extension = useInstalledExtensions().data?.find(item => item.id === id)
  return <Fact label="Extension">{extension
    ? <Link className="underline underline-offset-2" to={`/extensions/${extension.repository}`}>{extension.manifest.title}</Link> : "Not installed"}</Fact>
}
