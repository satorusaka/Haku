import { runtimeOAuthHost, type V1ExtensionManifest } from "@haku/contracts"
import { CloudIcon, Database01Icon, Image01Icon, Key01Icon, Link01Icon, Location01Icon, Router01Icon, SecurityCheckIcon, TouchInteraction01Icon, UserCircleIcon } from "@hugeicons/core-free-icons"
import type { ReactNode } from "react"
import { StudioIcon, type StudioGlyph } from "@/components/haku/icon"
import { bytes } from "./runtime-permissions"

function Item({ icon, title, detail, secrets }: { icon: StudioGlyph; title: ReactNode; detail?: ReactNode; secrets?: string[] }) {
  return <li className="flex gap-4 border-b border-haku-divider-subtle py-4 last:border-b-0">
    <StudioIcon icon={icon} size={20} strokeWidth={1.5} className="mt-0.5 shrink-0 text-haku-secondary" />
    <div className="min-w-0 flex-1 wrap-anywhere">
      <p className="text-sm font-medium">{title}</p>
      {detail && <p className="mt-0.5 text-sm text-haku-secondary">{detail}</p>}
      {secrets?.map(secret => <p key={secret} className="mt-2 flex items-center gap-2 text-xs text-haku-secondary">
        <StudioIcon icon={Key01Icon} size={14} aria-hidden />Gets your {secret}
      </p>)}
    </div>
  </li>
}

/** Everything an extension's code can reach, one line each, and which of the Owner's values go where. */
export function AccessList({ manifest }: { manifest: V1ExtensionManifest }) {
  const { runtime } = manifest
  if (!runtime) return <ul><Item icon={SecurityCheckIcon} title="Runs no code" detail="Its widgets only read resources you share with a Space." /></ul>
  const labels = new Map((manifest.connection?.settings ?? []).map(setting => [setting.key, setting.label]))
  const label = (key: string) => labels.get(key) ?? key
  const secretsFor = (target: string) => Object.entries(runtime.sendTo).filter(([, targets]) => targets.includes(target)).map(([key]) => label(key))
  // A value sent somewhere without a line of its own would otherwise go unsaid.
  const shown = new Set([...runtime.network.map(entry => entry.host), ...runtime.local.map(entry => `local:${entry.setting}`)])
  const elsewhere = Object.entries(runtime.sendTo).flatMap(([key, targets]) => targets.filter(target => !shown.has(target)).map(target => ({ key, target })))
  return <ul>
    {runtime.network.map(entry => <Item key={entry.host} icon={CloudIcon} title={entry.host} detail={entry.purpose} secrets={secretsFor(entry.host)} />)}
    {runtime.local.map(entry => <Item key={entry.setting} icon={Router01Icon} title={`The device you enter for ${label(entry.setting)}`} detail={entry.purpose}
      secrets={secretsFor(`local:${entry.setting}`)} />)}
    {runtime.addresses.map(entry => <Item key={entry.setting} icon={Link01Icon} title={`The addresses you enter in ${label(entry.setting)}`} detail={entry.purpose} />)}
    {runtime.pictures && <Item icon={Image01Icon} title="Pictures from any website" detail={runtime.pictures.purpose} />}
    {elsewhere.map(({ key, target }) => <Item key={key + target} icon={Key01Icon} title={target.startsWith("local:") ? `The address you enter for ${label(target.slice(6))}` : target} secrets={[label(key)]} />)}
    {runtime.oauth && <Item icon={UserCircleIcon} title={`Your ${runtime.oauth.provider} account`} detail={[runtime.oauth.purpose, runtimeOAuthHost(runtime.oauth)].filter(Boolean).join(" · ")} />}
    {runtime.location && <Item icon={Location01Icon} title={runtime.location.precision === "precise" ? "Exact location" : "Approximate location"} detail={runtime.location.purpose} />}
    <Item icon={Database01Icon} title="Storage" detail={`Up to ${bytes(runtime.storageBytes)} on this server`} />
    <Item icon={TouchInteraction01Icon} title={runtime.actions ? "Widget controls" : "No control"}
      detail={runtime.actions ? "Responds when someone uses its widgets’ controls" : "Read-only"} />
  </ul>
}
