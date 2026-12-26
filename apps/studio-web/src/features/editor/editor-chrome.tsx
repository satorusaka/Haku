import { useCallback, useState, type ReactNode } from "react"
import { Link, useSearchParams } from "react-router"
import { ArrowLeft02Icon } from "@hugeicons/core-free-icons"
import { StudioIcon } from "@/components/haku/icon"
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb"
import { Skeleton } from "@/components/ui/skeleton"
import { usePageTitle } from "@/hooks/use-page-title"
import { Brand, ShellBrand, ShellHeader, ShellHeaderActions } from "@/shell/app-shell"

/** Where the editor goes back to: the display, or guided setup when that opened it (`?setup`). */
export function useEditorParent(displayId: string) {
  const settingUp = useSearchParams()[0].has("setup")
  return settingUp ? { settingUp, pagesLink: "/setup/page", pagesLabel: "Setup" } : { settingUp, pagesLink: `/displays/${displayId}`, pagesLabel: "Displays" }
}

/** Tells the editor’s browser tab apart from the display’s own page. */
export const editorTabTitle = (name?: string) => name ? `Edit ${name}` : "Editor"

/** The editor's top bar, shared with its loading state so nothing moves when the editor opens. */
export function EditorHeader({ name, pagesLink, pagesLabel = "Displays", saveState, children }: {
  /** Undefined until the display has loaded. */
  name?: string
  /** Shows the breadcrumb back to the display. */
  pagesLink?: string
  pagesLabel?: string
  saveState?: ReactNode
  children?: ReactNode
}) {
  usePageTitle(editorTabTitle(name))
  const back = pagesLabel === "Displays" ? "Back to the display" : `Back to ${pagesLabel}`
  return <ShellHeader>
    <ShellBrand><Link to="/overview" aria-label="Haku, go to Overview" className="inline-flex rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"><Brand label="Haku" /></Link></ShellBrand>
    {pagesLink ? <Breadcrumb aria-label="Breadcrumb" className="min-w-0 px-4">
      <BreadcrumbList className="flex-nowrap text-[13px] sm:gap-2">
        <BreadcrumbItem>
          <BreadcrumbLink render={<Link to={pagesLink} />} className="inline-flex items-center gap-1.5 text-haku-secondary"
            aria-label={back} title={back}>
            <StudioIcon icon={ArrowLeft02Icon} className="size-4" aria-hidden />{pagesLabel}
          </BreadcrumbLink>
        </BreadcrumbItem>
        <BreadcrumbSeparator className="text-haku-tertiary">/</BreadcrumbSeparator>
        <BreadcrumbItem className="min-w-0">
          {name === undefined ? <Skeleton aria-hidden className="h-3.5 w-28" />
            : <h1 className="min-w-0 truncate font-normal"><BreadcrumbPage className="text-haku-primary">{name}</BreadcrumbPage></h1>}
        </BreadcrumbItem>
      </BreadcrumbList>
    </Breadcrumb> : <h1 className="min-w-0 truncate px-4 text-[13px] font-normal">{name}</h1>}
    {saveState}
    <ShellHeaderActions>{children}</ShellHeaderActions>
  </ShellHeader>
}

/** Tracks an element's rendered height, so the canvas can keep pages clear of the controls floating over it. */
export function useElementHeight<T extends HTMLElement>() {
  const [ref, { height }] = useElementSize<T>()
  return [ref, height] as const
}

/** An element's size as it changes, in whole pixels. */
export function useElementSize<T extends HTMLElement>() {
  const [size, setSize] = useState({ width: 0, height: 0 })
  const ref = useCallback((element: T | null) => {
    if (!element) return
    const update = () => {
      const box = element.getBoundingClientRect()
      const width = Math.ceil(box.width)
      const height = Math.ceil(box.height)
      setSize(previous => previous.width === width && previous.height === height ? previous : { width, height })
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return [ref, size] as const
}
