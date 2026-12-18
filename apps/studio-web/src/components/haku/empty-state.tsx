import type { ReactNode } from "react"

export function EmptyState({ icon, title, description, action }: {
  icon: ReactNode
  title: string
  description?: string
  action?: ReactNode
}) {
  return (
    <section className="flex flex-col items-center px-4 pt-8 pb-10 text-center lg:pt-9">
      <div aria-hidden className="mb-6 grid size-10 place-items-center rounded-lg border border-haku-divider bg-haku-raised text-haku-secondary [&>svg]:size-5">
        {icon}
      </div>
      <h2 className="wrap-anywhere text-base">{title}</h2>
      {description && <p className="mt-2 text-sm text-haku-secondary">{description}</p>}
      {action && <div className="mt-6">{action}</div>}
    </section>
  )
}
