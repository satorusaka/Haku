import { assetSource } from '@haku/browser/sample-pictures'
import { useEffect, useState } from "react"
import { type Connection, fixtureEnvironment, slotContent, type Revision } from "@haku/browser/widget-lab"
import { WidgetPage } from "@haku/renderer-react/widgets"

export function DevelopmentPreview({ session }: { session: Connection }) {
  const [active, setActive] = useState<Revision>()
  const [problem, setProblem] = useState("")
  useEffect(() => {
    let live = true
    void session.active().then(value => { if (live) setActive(value) })
      .catch(error => { if (live) setProblem(String(error)) })
    return () => { live = false }
  }, [session])
  if (!active) return <p role="status">{problem || "Loading revision…"}</p>
  const { footprint, settings, resources, manifest, digest, evidence, environment } = active
  const env = { ...fixtureEnvironment(session, footprint, new URLSearchParams(location.search)), ...environment }
  return <section className="space-y-3 p-6">
    <h2 className="font-medium">Published development revision</h2>
    <div data-artifact={digest} data-revision={active.revisionId} style={{ width: env.width, height: env.height }}>
      <WidgetPage resolveAsset={assetSource} {...{ footprint, settings, resources, manifest, env }} complications={slotContent(active, env)} registry={session.registry} />
    </div>
    <p className="text-muted-foreground text-xs">Read only · {evidence.targets.length} measured targets · {evidence.inputDigest.slice(0, 12)}</p>
  </section>
}
