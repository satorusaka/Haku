import type { ReactNode, Ref } from "react"

export function PageHeader({ title, description, children, headingRef }: {
  title: string
  description?: ReactNode
  children?: ReactNode
  headingRef?: Ref<HTMLHeadingElement>
}) {
  return (
    <header className="px-4 pt-2 pb-3 sm:px-6 sm:pt-4 sm:pb-8 lg:px-10 lg:pt-7 lg:pb-6">
      <h1 ref={headingRef} tabIndex={headingRef ? -1 : undefined} className="line-clamp-2 text-2xl leading-8 font-normal">{title}</h1>
      {description && <div className="mt-2 text-sm leading-5 text-haku-secondary">{description}</div>}
      {children}
    </header>
  )
}
