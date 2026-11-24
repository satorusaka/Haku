import type { ReactNode } from "react"
import { useSearchParams } from "react-router"

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { cn } from "@/lib/utils"

/**
 * Table page: header and toolbar keep the content padding; the table below runs edge to edge
 * across the content area (Haku DS · Template / Table page).
 */
export function TablePage({ header, toolbar, children }: { header: ReactNode; toolbar?: ReactNode; children: ReactNode }) {
  return (
    <div className="grid gap-6">
      {header}
      {toolbar}
      <div className="-mx-4 md:-mx-6 lg:-mx-10">{children}</div>
    </div>
  )
}

type DetailTab = { id: string; label: string; disabled?: boolean }

/** Detail page: header with actions, tabs under it (synced to ?tab=), then cards (Template / Detail page). */
export function DetailPage({
  header,
  tabs,
  children,
}: {
  header: ReactNode
  tabs?: DetailTab[]
  children: (tab: string) => ReactNode
}) {
  const [params, setParams] = useSearchParams()
  const first = tabs?.[0]?.id ?? ""
  const requested = params.get("tab")
  const tab = tabs?.some(t => t.id === requested && !t.disabled) ? requested! : first

  return (
    <div className="grid gap-6">
      {header}
      {tabs && tabs.length > 0 ? (
        <Tabs
          value={tab}
          onValueChange={value => {
            const next = new URLSearchParams(params)
            if (value === first) next.delete("tab")
            else next.set("tab", String(value))
            setParams(next, { replace: true })
          }}
        >
          <TabsList aria-label="Sections">
            {tabs.map(t => (
              <TabsTrigger key={t.id} value={t.id} disabled={t.disabled}>
                {t.label}
              </TabsTrigger>
            ))}
          </TabsList>
          {tabs.map(t => (
            <TabsContent key={t.id} value={t.id} className="pt-2">
              {t.id === tab ? children(t.id) : null}
            </TabsContent>
          ))}
        </Tabs>
      ) : (
        children(first)
      )}
    </div>
  )
}

/** Two-column card grid (2 : 1) that stacks on narrow screens. */
export function DetailGrid({ main, aside, className }: { main: ReactNode; aside?: ReactNode; className?: string }) {
  return (
    <div className={cn("grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]", className)}>
      <div className="grid min-w-0 gap-6">{main}</div>
      {aside ? <div className="grid min-w-0 gap-6">{aside}</div> : null}
    </div>
  )
}
