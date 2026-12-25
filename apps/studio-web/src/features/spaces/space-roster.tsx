import {
  ArrowDown02Icon as ArrowDownIcon,
  ArrowUp02Icon as ArrowUpIcon,
  Search01Icon as SearchIcon,
} from "@hugeicons/core-free-icons"
import type { IconSvgElement } from "@hugeicons/react"
import { StudioIcon } from "@/components/haku/icon"
import { useRef, useState, type ReactNode } from "react"
import { RosterSkeleton } from "@/features/skeletons/lists"
import { ActionMenu } from "@/components/haku/action-menu"
import { EmptyState } from "@/components/haku/empty-state"
import { SearchToolbar } from "@/components/haku/search-toolbar"
import { Button } from "@/components/ui/button"
import { MenuItem } from "@/components/ui/menu"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"

type Row = { id: string; name: string; searchText?: string }
type Column<Item> = { label: string; width: string; render: (item: Item) => ReactNode }
const columnLabel = "font-mono text-xs font-normal uppercase tracking-[0.1em] text-haku-tertiary"
const inset = "ps-6 lg:ps-10"

export function SpaceRoster<Item extends Row>({ label, primaryLabel, items, columns, renderName, renderStatus, renderActions,
  searchLabel, refreshLabel, refreshing, onRefresh, action, loading, children }: {
  label: string
  primaryLabel: string
  items: Item[]
  columns: Column<Item>[]
  renderName: (item: Item) => ReactNode
  renderStatus: Column<Item>["render"]
  renderActions?: (item: Item) => ReactNode
  searchLabel: string
  refreshLabel: string
  refreshing: boolean
  onRefresh: () => void
  loading: boolean
  action?: ReactNode
  children?: ReactNode
}) {
  const [search, setSearch] = useState("")
  const [sort, setSort] = useState<"ascending" | "descending">("ascending")
  const input = useRef<HTMLInputElement>(null)
  const term = search.trim().toLocaleLowerCase()
  const rows = items.filter(item => (item.searchText ?? item.name).toLocaleLowerCase().includes(term))
    .sort((a, b) => (sort === "ascending" ? 1 : -1) * a.name.localeCompare(b.name))
  const toggleSort = () => setSort(value => value === "ascending" ? "descending" : "ascending")

  return <>
    <div className="px-4 pb-4 sm:px-6 sm:pb-6 lg:px-10">
      <SearchToolbar searchLabel={searchLabel} refreshLabel={refreshLabel} sortLabel={`Sort ${label}`}
        search={search} onSearch={setSearch} inputRef={input} sort={sort} onSort={toggleSort}
        isRefreshing={refreshing} onRefresh={onRefresh} action={action} />
    </div>
    {children}
    {loading && <RosterSkeleton label={label} primaryLabel={primaryLabel} columns={columns} actions={Boolean(renderActions)} />}
    {items.length > 0 && (rows.length ? <>
      <Table aria-label={label} render={<div className="hidden md:block" />}
        className="table-fixed border-separate border-spacing-0 border-t border-haku-divider-subtle text-left">
        <TableHeader className="bg-haku-raised [&_th]:h-14 [&_th]:border-b [&_th]:border-haku-divider-subtle">
          <TableRow>
            <TableHead scope="col" aria-sort={sort} className={inset}>
              <Button variant="ghost" size="sm" className={`-ms-2.5 ${columnLabel}`} onClick={toggleSort}>
                {primaryLabel} {sort === "ascending" ? <StudioIcon icon={ArrowUpIcon} aria-hidden /> : <StudioIcon icon={ArrowDownIcon} aria-hidden />}
              </Button>
            </TableHead>
            {columns.map(column => <TableHead key={column.label} scope="col"
              className={`${columnLabel} ${column.width}`}>{column.label}</TableHead>)}
            <TableHead scope="col" className={`w-[16%] lg:w-[12%] ${columnLabel}`}>Status</TableHead>
            {renderActions && <TableHead scope="col" className="w-16 lg:w-20"><span className="sr-only">Actions</span></TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody className="[&_td]:h-14 [&_td]:border-b [&_td]:border-haku-divider-subtle">
          {rows.map(item => <TableRow key={item.id}>
            <TableCell className={`whitespace-normal wrap-anywhere ${inset}`}>{renderName(item)}</TableCell>
            {columns.map(column => <TableCell key={column.label}
              className="whitespace-normal wrap-anywhere text-haku-secondary">{column.render(item)}</TableCell>)}
            <TableCell className="whitespace-normal">{renderStatus(item)}</TableCell>
            {renderActions && <TableCell className="pe-6 text-end lg:pe-10">{renderActions(item)}</TableCell>}
          </TableRow>)}
        </TableBody>
      </Table>
      <ul aria-label={label} className="divide-y border-y border-haku-divider-subtle md:hidden">
        {rows.map(item => <li key={item.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3 gap-y-2 px-4 py-3 text-sm sm:px-6">
          <div className="min-w-0 wrap-anywhere">{renderName(item)}</div>
          <div className="flex items-center gap-2">{renderStatus(item)}{renderActions?.(item)}</div>
          <dl className="col-span-full flex flex-wrap gap-x-4 gap-y-1 text-xs text-haku-secondary">
            {columns.map(column => <div key={column.label} className="flex min-w-0 flex-wrap gap-x-1">
              <dt>{column.label}</dt>
              <dd className="min-w-0 wrap-anywhere">{column.render(item)}</dd>
            </div>)}
          </dl>
        </li>)}
      </ul>
    </> : <EmptyState icon={<StudioIcon icon={SearchIcon} />} title={`No ${label.toLocaleLowerCase()} match your search`}
      action={<Button variant="outline" onClick={() => { setSearch(""); input.current?.focus() }}>Clear search</Button>} />)}
  </>
}

export function SpaceRowAction({ name, label, icon, onSelect }: {
  name: string
  label: string
  icon: IconSvgElement
  onSelect: (trigger: HTMLButtonElement | null) => void
}) {
  const trigger = useRef<HTMLButtonElement>(null)
  return <ActionMenu label={`Actions for ${name}`} triggerRef={trigger}>
    <MenuItem closeOnClick variant="destructive" onClick={() => onSelect(trigger.current)}>
      <StudioIcon icon={icon} />{label}
    </MenuItem>
  </ActionMenu>
}

export function spaceDate(value: string | null | undefined) {
  return value ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(value)) : "—"
}
