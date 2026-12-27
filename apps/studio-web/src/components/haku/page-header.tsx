import type { ReactNode, Ref } from "react"

export function PageHeader({ title, description, actions, children, headingRef }: {
  title: string
  /** Buttons on the title's line, at the end. */
  actions?: ReactNode
  description?: ReactNode
  children?: ReactNode
  headingRef?: Ref<HTMLHeadingElement>
}) {
  return (
    <header className="px-4 pt-2 pb-3 sm:px-6 sm:pt-4 sm:pb-8 lg:px-10 lg:pt-7 lg:pb-6">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 ref={headingRef} tabIndex={headingRef ? -1 : undefined} className="line-clamp-2 me-auto text-2xl leading-8 font-normal">{title}</h1>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      {description && <div className="mt-2 text-sm leading-5 text-haku-secondary">{description}</div>}
      {children}
    </header>
  )
}
