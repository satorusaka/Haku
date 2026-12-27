import { GridViewIcon, LayoutTable01Icon, LayoutTwoRowIcon, ReloadIcon } from "@hugeicons/core-free-icons"
import type { V1ExtensionOrigin } from "@haku/contracts"
import type { ReactNode } from "react"
import { ChoiceSegments } from "@/components/haku/choice-segments"
import { StudioIcon } from "@/components/haku/icon"
import { SearchField } from "@/components/haku/search-field"
import { Button } from "@/components/ui/button"
import { originLabels } from "./data"

export type Origin = "all" | V1ExtensionOrigin
const views = ["rows", "grid", "table"] as const
export type View = typeof views[number]
const origins: { value: Origin; label: string }[] = [{ value: "all", label: "All" }, ...(["official", "community", "own"] as const).map(value => ({ value, label: originLabels[value] }))]

const viewKey = "haku.studio.discoverView"
export const savedView = (): View => { try { return views.find(view => view === localStorage.getItem(viewKey)) ?? "rows" } catch { return "rows" } }
export const saveView = (view: View) => { try { localStorage.setItem(viewKey, view) } catch { /* Private browsing: kept until the page closes. */ } }

export function DiscoverToolbar({ search, onSearch, origin, onOrigin, community, view, onView, refreshing, refreshDisabled, onRefresh, addButton }: {
  search: string; onSearch: (search: string) => void
  origin: Origin; onOrigin: (origin: Origin) => void
  /** The community catalog is on. */
  community: boolean
  view: View; onView: (view: View) => void
  refreshing: boolean; refreshDisabled: boolean; onRefresh: () => void
  addButton: ReactNode
}) {
  return <div className="mt-4 flex flex-wrap items-center gap-2">
    <SearchField label="Search extensions" value={search} onSearch={onSearch} className="w-full md:w-80" />
    <ChoiceSegments aria-label="Source" value={origin} onChange={onOrigin} options={origins.filter(item => community || item.value !== "community")} />
    <div className="flex items-center gap-2 max-md:contents md:ms-auto">
      <ChoiceSegments aria-label="View" className="max-md:ms-auto" value={view} onChange={onView} options={[
        { value: "rows", title: "Rows", label: <StudioIcon icon={LayoutTwoRowIcon} aria-label="Rows" /> },
        { value: "grid", title: "Grid", label: <StudioIcon icon={GridViewIcon} aria-label="Grid" /> },
        { value: "table", title: "Table", label: <StudioIcon icon={LayoutTable01Icon} aria-label="Table" /> },
      ]} />
      <Button variant="outline" size="icon" loading={refreshing} disabled={refreshDisabled} aria-label="Refresh extensions"
        onClick={onRefresh}><StudioIcon icon={ReloadIcon} aria-hidden /></Button>
      {addButton}
    </div>
  </div>
}
