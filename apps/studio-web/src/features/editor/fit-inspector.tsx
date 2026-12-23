import { useEffect, useState, type RefObject } from "react"
import { inspectLayout } from "@haku/renderer-react/widgets"

export function FitInspector({ host, stamp }: { host: RefObject<HTMLDivElement | null>; stamp: string }) {
  const [report, setReport] = useState<ReturnType<typeof inspectLayout>>()
  const [coverage, setCoverage] = useState("")
  useEffect(() => {
    const article = host.current?.querySelector<HTMLElement>(".hw")
    if (!article) return
    let frame = 0
    let live = true
    function schedule() {
      if (!article || !live) return
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        setReport(inspectLayout(article))
        setCoverage(article.querySelector<HTMLElement>("[data-coverage]")?.dataset.coverage ?? "")
      })
    }
    const observer = new MutationObserver(schedule)
    observer.observe(article, { childList: true, characterData: true, subtree: true })
    void document.fonts.ready.then(schedule)
    return () => { live = false; observer.disconnect(); cancelAnimationFrame(frame) }
  }, [host, stamp])
  if (!report) return null
  const { status, path, available, required, removed, alternative, attempts } = report
  const size = (box: typeof available) => Math.ceil(box.width) + " × " + Math.ceil(box.height)
  return <details className="text-xs text-muted-foreground" data-fit={status}>
    <summary className="cursor-pointer">Layout · {status === "ok" ? "Fits" : status}</summary>
    <div className="mt-2 space-y-1 break-words">
      <p>{path} · Available {size(available)} px · Required {size(required)} px</p>
      <p>Alternative {alternative + 1} · Attempts {attempts} · Removed {removed.join(", ") || "none"}</p>
      {coverage && <p>Coverage · {coverage}</p>}
      {status !== "ok" && <p>Choose a larger footprint or add a compact alternative preserving required values.</p>}
    </div>
  </details>
}
