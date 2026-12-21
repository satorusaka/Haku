import { createRoot } from "react-dom/client"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { MemoryRouter } from "react-router"
import OnboardingMock from "@/routes/onboarding-mock"
import { builtin } from "@/features/editor/sample"
import { ThemeProvider } from "@/theme/theme"
import "@/styles.css"

// The editor reads calendars from the server; answer with the widget's own sample, moved from its date (12 Dec) to today.
const shift = Math.round((Date.now() - Date.parse("2026-12-12T02:09:30Z")) / 86_400_000) * 86_400_000
const moved = (value: string) => value.length === 10 ? new Date(Date.parse(value) + shift).toISOString().slice(0, 10) : new Date(Date.parse(value) + shift).toISOString()
window.fetch = async input => {
  if (!String(input instanceof Request ? input.url : input).includes("calendar-range")) throw new TypeError("No server in the mock")
  const report = structuredClone(builtin("haku.up-next").preview!.reports!.schedule) as { events: { start: string; end: string }[]; range: { start: string; end: string }; coverage: { start: string; end: string }[]; asOf: string }
  for (const span of [...report.events, report.range, ...report.coverage]) { span.start = moved(span.start); span.end = moved(span.end) }
  report.asOf = new Date().toISOString()
  return Response.json(report)
}

// MOCK ONLY. `#a-connect` opens layout A at Connect; `-bare` hides the mock bar for screenshots.
const [layout, step, bare] = location.hash.slice(1).split("-")
const client = new QueryClient({ defaultOptions: { queries: { retry: false, enabled: false } } })
createRoot(document.getElementById("root")!).render(<ThemeProvider><QueryClientProvider client={client}><MemoryRouter>
  <OnboardingMock initialLayout={layout === "b" ? "b" : "a"} initialStep={(step || "account") as "account"} bar={bare !== "bare"} />
</MemoryRouter></QueryClientProvider></ThemeProvider>)
