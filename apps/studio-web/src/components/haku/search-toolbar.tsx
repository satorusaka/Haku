import { ArrowDown, ArrowUp, RotateCw, Search } from "lucide-react"
import type { ReactNode, Ref } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"

export function SearchToolbar({ searchLabel, refreshLabel, sortLabel, search, onSearch, inputRef, isRefreshing, onRefresh, sort, onSort, action }: {
  searchLabel: string
  refreshLabel: string
  sortLabel: string
  search: string
  onSearch: (value: string) => void
  inputRef?: Ref<HTMLInputElement>
  isRefreshing: boolean
  onRefresh: () => void
  sort: "ascending" | "descending"
  onSort: () => void
  action?: ReactNode
}) {
  return <div className="mt-4 flex flex-wrap items-center gap-2 sm:mt-6">
    <div className="relative order-last w-full md:order-none md:w-80">
      <Input ref={inputRef} type="search" aria-label={searchLabel} placeholder={searchLabel} value={search}
        onChange={event => onSearch(event.currentTarget.value)} className="[&_input]:ps-8" />
      <Search className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-haku-secondary" aria-hidden />
    </div>
    <Button variant="outline" size="icon" loading={isRefreshing} onClick={onRefresh} aria-label={refreshLabel}><RotateCw aria-hidden /></Button>
    <Button variant="outline" size="icon" className="md:hidden" onClick={onSort}
      aria-label={`${sortLabel} ${sort === "ascending" ? "descending" : "ascending"}`}>
      {sort === "ascending" ? <ArrowUp aria-hidden /> : <ArrowDown aria-hidden />}
    </Button>
    {action}
  </div>
}
