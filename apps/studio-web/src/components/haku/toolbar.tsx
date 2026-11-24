import { useEffect, useRef, useState, type ReactNode } from "react"
import { FilterHorizontalIcon, RefreshIcon, Search01Icon } from "@hugeicons/core-free-icons"

import { Icon } from "@/components/icon"
import { Button } from "@/components/ui/button"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { Kbd } from "@/components/ui/kbd"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { useIsTablet } from "@/hooks/use-media-query"
import { cn } from "@/lib/utils"

type ToolbarProps = {
  search?: { value: string; onChange: (value: string) => void; placeholder: string; label: string }
  /** Filter controls, shown inline from 768 px and in a popover on phones. */
  filters?: ReactNode
  /** Number of active filters, shown on the phone filter button. */
  activeFilters?: number
  onRefresh?: () => void
  refreshing?: boolean
  /** Optional view toggle (Segmented) before the primary action. */
  view?: ReactNode
  /** The primary action, right-aligned. */
  primary?: ReactNode
  className?: string
}

function IconButton({ label, shortcut, children, ...props }: React.ComponentProps<typeof Button> & { label: string; shortcut?: string }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<Button variant="secondary" size="icon-m" aria-label={label} {...props} />}>{children}</TooltipTrigger>
      <TooltipContent>
        {label}
        {shortcut ? <Kbd>{shortcut}</Kbd> : null}
      </TooltipContent>
    </Tooltip>
  )
}

/**
 * Haku DS · Toolbar: search (⌘K), filters, refresh, view toggle and the primary action on the right.
 * Below 768 px the search and filters collapse to icon buttons.
 */
export function Toolbar({ search, filters, activeFilters = 0, onRefresh, refreshing, view, primary, className }: ToolbarProps) {
  const isTablet = useIsTablet()
  const [searchOpen, setSearchOpen] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  // ⌘K / Ctrl+K focuses the search field.
  useEffect(() => {
    if (!search) return
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault()
        setSearchOpen(true)
        requestAnimationFrame(() => input.current?.focus())
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [search])

  const searchField = search ? (
    <InputGroup className={cn(isTablet ? "w-80" : "w-full")}>
      <InputGroupAddon>
        <Icon icon={Search01Icon} />
      </InputGroupAddon>
      <InputGroupInput
        ref={input}
        type="search"
        aria-label={search.label}
        placeholder={search.placeholder}
        value={search.value}
        onChange={event => search.onChange(event.target.value)}
        onKeyDown={event => {
          if (event.key === "Escape" && !isTablet && !search.value) setSearchOpen(false)
        }}
      />
      {isTablet ? (
        <InputGroupAddon align="inline-end">
          <Kbd>⌘K</Kbd>
        </InputGroupAddon>
      ) : null}
    </InputGroup>
  ) : null

  const refresh = onRefresh ? (
    <IconButton label="Refresh" onClick={onRefresh} disabled={refreshing}>
      <Icon icon={RefreshIcon} className={cn(refreshing && "animate-spin motion-reduce:animate-none")} />
    </IconButton>
  ) : null

  if (isTablet) {
    return (
      <div className={cn("flex items-center gap-2", className)}>
        {filters}
        {searchField}
        {refresh}
        <div className="ml-auto flex items-center gap-2">
          {view}
          {primary}
        </div>
      </div>
    )
  }

  return (
    <div className={cn("grid gap-2", className)}>
      <div className="flex items-center gap-2">
        {search ? (
          <IconButton
            label={searchOpen ? "Hide search" : "Search"}
            aria-expanded={searchOpen}
            onClick={() => {
              setSearchOpen(open => !open)
              requestAnimationFrame(() => input.current?.focus())
            }}
          >
            <Icon icon={Search01Icon} />
          </IconButton>
        ) : null}
        {filters ? (
          <Popover>
            <PopoverTrigger
              render={
                <Button
                  variant="secondary"
                  size="icon-m"
                  aria-label={activeFilters ? `Filters, ${activeFilters} active` : "Filters"}
                  className="relative"
                />
              }
            >
              <Icon icon={FilterHorizontalIcon} />
              {activeFilters ? <span className="absolute top-1 right-1 size-1.5 rounded-full bg-accent-solid" aria-hidden /> : null}
            </PopoverTrigger>
            <PopoverContent align="start" className="w-[min(20rem,calc(100vw-2rem))]">
              {filters}
            </PopoverContent>
          </Popover>
        ) : null}
        {refresh}
        <div className="ml-auto flex items-center gap-2">
          {view}
          {primary}
        </div>
      </div>
      {searchOpen || search?.value ? searchField : null}
    </div>
  )
}
