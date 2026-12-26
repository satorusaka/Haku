import { Link } from "react-router"
import { capabilityLabel } from "@/features/integrations/capability-label"
import { useIntegrations, useProviders } from "@/features/integrations/data"
import { byUrgency } from "@/features/integrations/integration-state"
import { useSignedInOwner } from "@/session/session"
import type { CatalogEntry } from "./catalog"

const linkClasses = "text-foreground underline underline-offset-2"

/**
 * Under an input that nothing enabled can fill: what is missing, and for the Owner a link to the page that fixes it.
 * An Editor can't open Integrations, so they are told who can.
 */
export function NoResources({ capability, extension }: {
  capability: string
  /** The extension the widget comes from, whose own integration fills it. */
  extension?: CatalogEntry["extension"]
}) {
  const owner = useSignedInOwner()
  return <p className="text-xs text-haku-secondary" role="note">
    No {capabilityLabel(capability) ?? "matching"} resources yet. {owner ? <SetUpLink extension={extension} /> : "Ask the Owner to add one."}
  </p>
}

/**
 * An extension's widget leads to that extension's form, or to its connection when it has one already: that one needs
 * attention, or has its resources turned off. Any other widget leads to everything that can be connected.
 */
function SetUpLink({ extension }: { extension?: CatalogEntry["extension"] }) {
  const providers = useProviders()
  const integrations = useIntegrations()
  if (extension && (providers.isPending || integrations.isPending)) return null
  const connection = extension && integrations.data?.filter(item => item.extensionId === extension.id).sort(byUrgency)[0]
  const connects = extension && providers.data?.some(item => item.extensionId === extension.id)
  const [to, label] = connection ? [`/integrations/${connection.id}`, `Open ${connection.name}`]
    : connects ? [`/integrations/new?extension=${encodeURIComponent(extension.id)}`, `Set up ${extension.title}`]
    : ["/integrations/new", "Add integration"]
  return <>
    <Link to={to} className={linkClasses}>{label}</Link>
    {/* What fills it may be connected already, with its resources turned off. */}
    {!connects && !connection && Boolean(integrations.data?.length) && <> or turn one on in <Link to="/integrations" className={linkClasses}>Integrations</Link></>}
  </>
}
