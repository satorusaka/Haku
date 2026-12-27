import { runtimeOAuthHost, type V1ExtensionManifest } from "@haku/contracts"
import { useId, type ReactNode } from "react"
import { LabelBadge } from "@/shell/status-badge"

type Manifest = V1ExtensionManifest
const protocolNames: Record<string, string> = {
  http: "HTTP", https: "HTTPS", ws: "WebSocket", wss: "WebSocket", mqtt: "MQTT", mqtts: "MQTT", tcp: "TCP", udp: "UDP",
}

/**
 * The access labels for an extension that runs code (HAK-203): every one that applies, widest last. Each stands for a
 * line below it, so leaving one out (Internet beside Location, say) would read as the module not doing it.
 */
export function accessRating(manifest: Manifest) {
  const runtime = manifest.runtime
  if (!runtime) return []
  const labels: string[] = []
  if (runtime.network.length || runtime.addresses.length || runtime.pictures) labels.push("Internet")
  if (runtime.location) labels.push(runtime.location.precision === "precise" ? "Exact location" : "Approximate location")
  if (runtime.local.length) labels.push("Home network")
  if (runtime.oauth) labels.push("Your account")
  if (runtime.actions) labels.push("Widget actions")
  return labels
}

export function AccessRating({ manifest }: { manifest: Manifest }) {
  const labels = accessRating(manifest)
  if (!labels.length) return null
  return <span className="inline-flex flex-wrap gap-1.5">{labels.map(label => <LabelBadge key={label}>{label}</LabelBadge>)}</span>
}

/** Recent CPU as a share of one core, such as 0.4%. */
export const cpu = (percent: number) => `${percent.toLocaleString(undefined, { maximumFractionDigits: percent < 10 ? 1 : 0 })}%`

export function bytes(count: number) {
  return count >= 1024 * 1024 ? `${Math.round(count / (1024 * 1024) * 10) / 10} MB` : `${Math.max(1, Math.round(count / 1024))} KB`
}

function Line({ children, detail }: { children: ReactNode; detail?: string }) {
  return <li className="border-b border-haku-divider-subtle px-4 py-2.5 last:border-b-0">
    <p className="text-sm text-haku-primary">{children}</p>
    {detail && <p className="mt-0.5 text-sm text-haku-secondary">{detail}</p>}
  </li>
}

/**
 * "Runs on your Haku server" (ADR-041, HAK-207): one line per permission the release's runtime module asks for, in the
 * order the Owner weighs them. Install and update previews show it above "Install and allow".
 */
export function RuntimePermissions({ manifest }: { manifest: Manifest }) {
  const runtime = manifest.runtime
  const heading = useId()
  if (!runtime) return null
  const signInHost = runtime.oauth && runtimeOAuthHost(runtime.oauth)
  const settings = new Map((manifest.connection?.settings ?? []).map(setting => [setting.key, setting.label]))
  const destination = (target: string) => target.startsWith("local:")
    ? `the address you enter for ${settings.get(target.slice(6)) ?? target.slice(6)}` : target
  const list = (items: string[]) => items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`
  return <section aria-labelledby={heading} className="mt-4">
    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
      <h3 id={heading} className="font-mono text-xs tracking-[0.1em] text-haku-tertiary uppercase">Runs on your Haku server</h3>
      <AccessRating manifest={manifest} />
    </div>
    <ul className="rounded-lg border border-haku-divider-subtle">
      {runtime.network.map(entry => <Line key={entry.host} detail={entry.purpose}>Contacts <strong>{entry.host}</strong></Line>)}
      {runtime.local.map(device => <Line key={device.setting} detail={device.purpose}>
        Connects to the device you enter for <strong>{settings.get(device.setting) ?? device.setting}</strong>, over{" "}
        {list([...new Set(device.protocols.map(protocol => protocolNames[protocol] ?? protocol))])}
        {device.ports.length ? `, ports ${device.ports.join(", ")}` : ""}
      </Line>)}
      {runtime.addresses.map(entry => <Line key={entry.setting} detail={entry.purpose}>
        Connects to the addresses you enter in <strong>{settings.get(entry.setting) ?? entry.setting}</strong>
      </Line>)}
      {runtime.pictures && <Line detail={runtime.pictures.purpose}>Shows pictures from <strong>any website</strong></Line>}
      {runtime.location && <Line detail={runtime.location.precision === "precise"
        ? `${runtime.location.purpose}. You can give it an approximate location instead on its connection page.`.replace(/\.\. /, ". ")
        : runtime.location.purpose}>
        Uses the household’s <strong>{runtime.location.precision === "precise" ? "exact location" : "approximate location"}</strong>
        {runtime.location.precision === "coarse" ? " (to about 1 km)" : ""}
      </Line>}
      {Object.entries(runtime.sendTo).map(([key, targets]) => <Line key={key}>
        Sends your <strong>{settings.get(key) ?? key}</strong> only to {list(targets.map(destination))}
      </Line>)}
      {runtime.oauth && <Line detail={`${runtime.oauth.purpose}.${runtime.oauth.scopes.length ? ` Asks for: ${runtime.oauth.scopes.join(", ")}.` : ""} Only ${list(runtime.oauth.sendTo)} gets the sign-in; the extension never sees your password${runtime.oauth.flow === "module" ? ", and sees the sign-in once, as you approve it" : " or tokens"}.`.replace(/\.\. /, ". ")}>
        Signs in to your <strong>{runtime.oauth.provider} account</strong>{signInHost ? ` (${signInHost})` : ""}
      </Line>}
      {runtime.actions && <Line>Responds when someone uses its <strong>widgets’ controls</strong>, such as play or a switch</Line>}
      <Line>{runtime.live ? "Stays connected for new data" : `Checks for new data every ${runtime.refreshSeconds} seconds`} and stores up to <strong>{bytes(runtime.storageBytes)}</strong> on this server</Line>
    </ul>
    <p className="mt-2 text-sm text-haku-secondary">Haku runs it in a sandbox and refuses anything not listed here.</p>
  </section>
}

/** The one-time notice before the first extension that runs code (HAK-203 wording, sources in HAK-762). */
export function CodeNotice() {
  return <div className="space-y-3 text-sm text-haku-secondary">
    <p>Some extensions include a small program that runs on this server to fetch data or control devices. Haku runs it in a sandbox. It can reach only the websites and home devices it lists. It never sees the passwords or keys you enter, and it can’t read Haku’s database or files.</p>
    <p>Before you install an extension, you’ll see what it can reach. Haku makes the official extensions. It only checks community ones automatically. It doesn’t check repositories you add, so only add ones from people you trust.</p>
  </div>
}
