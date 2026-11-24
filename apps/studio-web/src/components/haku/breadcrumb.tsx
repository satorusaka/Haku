import { Fragment } from "react"
import { Link } from "react-router"

import { cn } from "@/lib/utils"

export type Crumb = { label: string; to?: string }

/** Studio / Breadcrumb ("Home lab / Displays"). The last crumb is the current page. */
export function Breadcrumb({ items, className }: { items: Crumb[]; className?: string }) {
  return (
    <nav aria-label="Breadcrumb" className={cn("min-w-0", className)}>
      <ol className="flex min-w-0 items-center gap-2 text-text-secondary">
        {items.map((item, index) => {
          const last = index === items.length - 1
          return (
            <Fragment key={`${item.label}-${index}`}>
              {index > 0 ? (
                <li aria-hidden className="text-text-tertiary">
                  /
                </li>
              ) : null}
              <li className={cn("min-w-0 truncate", last && "text-text-primary")}>
                {item.to && !last ? (
                  <Link to={item.to} className="rounded-sm hover:text-text-primary focus-ring">
                    {item.label}
                  </Link>
                ) : (
                  <span aria-current={last ? "page" : undefined}>{item.label}</span>
                )}
              </li>
            </Fragment>
          )
        })}
      </ol>
    </nav>
  )
}
