import type { ReactNode } from "react"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"

/** The Haku empty state (component map: icon, title, a clear recovery action), built on coss Empty. */
export function EmptyState({ icon, title, description, action }: {
  icon: ReactNode
  title: string
  description?: string
  action?: ReactNode
}) {
  return (
    <section><Empty className="flex-none px-4 pt-8 pb-10 md:pt-9 md:pb-10">
      <EmptyHeader>
        <EmptyMedia variant="icon" aria-hidden className="text-haku-secondary [&_svg]:size-5">{icon}</EmptyMedia>
        <EmptyTitle role="heading" aria-level={2} className="wrap-anywhere font-sans text-base font-normal">{title}</EmptyTitle>
        {description && <EmptyDescription className="mt-2 text-haku-secondary">{description}</EmptyDescription>}
      </EmptyHeader>
      {action && <EmptyContent>{action}</EmptyContent>}
    </Empty></section>
  )
}
