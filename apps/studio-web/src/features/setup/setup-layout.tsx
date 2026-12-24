import type { ReactNode } from "react"
import { Button } from "@/components/ui/button"
import { usePageTitle } from "@/hooks/use-page-title"
import { cn } from "@/lib/utils"
import { Brand } from "@/shell/app-shell"
import "./setup.css"

export const setupSteps = ["account", "household", "connect", "screen", "page", "done"] as const
export type SetupStep = typeof setupSteps[number]
const counted = setupSteps.length - 1

function Progress({ step }: { step: SetupStep }) {
  const at = setupSteps.indexOf(step)
  if (at >= counted) return null
  return <div role="img" aria-label={`Step ${at + 1} of ${counted}`} className="flex gap-1.5">
    {setupSteps.slice(0, counted).map((item, index) =>
      <span key={item} className={cn("h-1 w-5 rounded-full transition-colors", index <= at ? "bg-haku-primary" : "bg-haku-divider")} />)}
  </div>
}

/** Guided setup's page (HAK-532): the step beside the screen it is setting up, or under it on a phone. */
export function SetupLayout({ step, title, note, actions, screen, onSkip, children }: {
  step: SetupStep; title: string; note: string; actions: ReactNode; screen: ReactNode
  /** Ends setup and opens Overview. */
  onSkip?: () => void
  children: ReactNode
}) {
  usePageTitle("Setup")
  const skip = onSkip && <Button variant="ghost" size="sm" onClick={onSkip}>Skip setup</Button>
  return <main className="studio-shell-type flex h-dvh flex-col-reverse text-haku-primary lg:flex-row">
    <section aria-labelledby="setup-title" className="flex min-h-0 flex-1 flex-col bg-background lg:w-[46%] lg:max-w-[600px] lg:flex-none lg:border-e lg:border-haku-divider-subtle">
      <div className="flex h-16 shrink-0 items-center gap-4 px-10 pt-4 max-lg:hidden"><Brand label="Haku" /><span className="me-auto" />{skip}<Progress step={step} /></div>
      <div key={step} className="setup-step grid min-h-0 flex-1 auto-rows-max content-start gap-7 overflow-y-auto px-5 py-6 lg:px-10 lg:pt-[9vh]">
        <div className="grid gap-2">
          <h1 id="setup-title" className="text-[28px] leading-9 font-normal tracking-[-0.01em]">{title}</h1>
          <p className="text-sm text-haku-secondary">{note}</p>
        </div>
        {children}
      </div>
      <footer className="flex shrink-0 items-center gap-2 border-t border-haku-divider-subtle px-5 py-4 lg:px-10">{actions}</footer>
    </section>
    <section aria-label="Your screen" className="flex h-[30dvh] min-w-0 shrink-0 flex-col bg-haku-canvas bg-[radial-gradient(var(--haku-studio-divider)_1px,transparent_1px)] bg-size-[20px_20px] lg:h-auto lg:flex-1 lg:shrink lg:p-10">
      <div className="flex h-12 items-center gap-3 px-5 pt-4 lg:hidden"><Brand label="Haku" /><span className="me-auto" />{skip}<Progress step={step} /></div>
      <div className="min-h-0 flex-1">{screen}</div>
    </section>
  </main>
}

export const setupCard = "divide-y divide-haku-divider-subtle overflow-hidden rounded-xl border border-haku-divider-subtle bg-card text-sm"

export function SetupRow({ icon, title, note, children }: { icon: ReactNode; title: ReactNode; note?: ReactNode; children?: ReactNode }) {
  return <div className="flex min-h-14 items-center gap-3 px-3.5 py-2.5">
    <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-haku-divider-subtle bg-haku-raised text-haku-secondary">{icon}</span>
    <div className="me-auto min-w-0"><p className="truncate">{title}</p>{note && <p className="line-clamp-2 text-xs text-haku-secondary">{note}</p>}</div>
    {children}
  </div>
}
