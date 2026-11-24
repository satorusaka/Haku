import { useMemo, useState, type ReactNode } from "react"
import { ArrowUpDownIcon, SortByDown01Icon, SortByUp01Icon } from "@hugeicons/core-free-icons"

import { MobileListRow } from "@/components/haku/mobile-list-row"
import { Icon } from "@/components/icon"
import { Skeleton } from "@/components/ui/skeleton"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { useIsTablet } from "@/hooks/use-media-query"
import { cn } from "@/lib/utils"

export type Column<T> = {
  id: string
  header: string
  cell: (row: T) => ReactNode
  /** Value used for client-side sorting. Omit to make the column unsortable. */
  sortValue?: (row: T) => string | number
  className?: string
}

export type MobileRow = { title: ReactNode; meta?: ReactNode; status?: ReactNode; to: string }

export type DataTableState = "loading" | "ready" | "empty" | "no-results" | "error"

type DataTableProps<T> = {
  /** Accessible name for the table ("Displays"). */
  label: string
  columns: Column<T>[]
  rows: T[]
  rowKey: (row: T) => string
  state: DataTableState
  /** The row ⋮ menu. */
  rowActions?: (row: T) => ReactNode
  /** Below 768 px, rows become Mobile list rows. */
  mobileRow: (row: T) => MobileRow
  /** Shown for empty, no-results and error. */
  emptyState?: ReactNode
  initialSort?: { id: string; direction: "ascending" | "descending" }
  /** Number of skeleton rows while loading. */
  skeletonRows?: number
}

/**
 * Haku DS · Studio / Table: full-width table with a tinted header band, uppercase mono sortable
 * labels, 56 px rows and a ⋮ menu per row. Edge-to-edge inside TablePage.
 */
export function DataTable<T>({
  label,
  columns,
  rows,
  rowKey,
  state,
  rowActions,
  mobileRow,
  emptyState,
  initialSort,
  skeletonRows = 3,
}: DataTableProps<T>) {
  const isTablet = useIsTablet()
  const [sort, setSort] = useState(initialSort)

  const sorted = useMemo(() => {
    const column = columns.find(c => c.id === sort?.id)
    if (!sort || !column?.sortValue) return rows
    const value = column.sortValue
    const factor = sort.direction === "ascending" ? 1 : -1
    return [...rows].sort((a, b) => {
      const x = value(a)
      const y = value(b)
      return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), undefined, { sensitivity: "base", numeric: true })) * factor
    })
  }, [rows, columns, sort])

  if (state === "empty" || state === "no-results" || state === "error") {
    return <div className="border-t border-border-default">{emptyState}</div>
  }

  if (!isTablet) {
    return (
      <ul aria-label={label} aria-busy={state === "loading" || undefined} className="border-t border-border-default">
        {state === "loading"
          ? Array.from({ length: skeletonRows }, (_, i) => (
              <li key={i} className="flex min-h-16 items-center gap-3 border-b border-border-default px-4 py-3" aria-hidden>
                <div className="grid flex-1 gap-2">
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-3 w-48" />
                </div>
                <Skeleton className="h-5 w-16" />
              </li>
            ))
          : sorted.map(row => {
              const mobile = mobileRow(row)
              return <MobileListRow key={rowKey(row)} {...mobile} actions={rowActions?.(row)} />
            })}
      </ul>
    )
  }

  const edge = "first:pl-6 last:pr-6 lg:first:pl-10 lg:last:pr-10"
  return (
    <Table aria-label={label} aria-busy={state === "loading" || undefined} className="table-fixed">
      <TableHeader>
        <TableRow>
          {columns.map(column => {
            const active = sort?.id === column.id
            return (
              <TableHead
                key={column.id}
                className={cn(edge, column.className)}
                aria-sort={column.sortValue ? (active ? sort!.direction : "none") : undefined}
              >
                {column.sortValue ? (
                  <button
                    type="button"
                    className="group/sort -mx-1 inline-flex items-center gap-1.5 rounded-sm px-1 uppercase hover:text-text-primary focus-ring"
                    onClick={() =>
                      setSort(current => ({
                        id: column.id,
                        direction: current?.id === column.id && current.direction === "ascending" ? "descending" : "ascending",
                      }))
                    }
                  >
                    {column.header}
                    <Icon
                      icon={active ? (sort!.direction === "ascending" ? SortByUp01Icon : SortByDown01Icon) : ArrowUpDownIcon}
                      className={cn(!active && "text-text-tertiary opacity-0 group-hover/sort:opacity-100 group-focus-visible/sort:opacity-100")}
                    />
                  </button>
                ) : (
                  column.header
                )}
              </TableHead>
            )
          })}
          {rowActions ? (
            <TableHead className={cn(edge, "w-16 text-right")}>
              <span className="sr-only">Actions</span>
            </TableHead>
          ) : null}
        </TableRow>
      </TableHeader>
      <TableBody>
        {state === "loading"
          ? Array.from({ length: skeletonRows }, (_, i) => (
              <TableRow key={i} aria-hidden className="hover:bg-transparent">
                {columns.map((column, c) => (
                  <TableCell key={column.id} className={cn(edge, column.className)}>
                    <Skeleton className={cn("h-4", c === 0 ? "w-40" : "w-20")} />
                  </TableCell>
                ))}
                {rowActions ? <TableCell className={edge} /> : null}
              </TableRow>
            ))
          : sorted.map(row => (
              <TableRow key={rowKey(row)}>
                {columns.map(column => (
                  <TableCell key={column.id} className={cn(edge, "max-w-0 overflow-hidden", column.className)}>
                    {column.cell(row)}
                  </TableCell>
                ))}
                {rowActions ? <TableCell className={cn(edge, "text-right")}>{rowActions(row)}</TableCell> : null}
              </TableRow>
            ))}
      </TableBody>
    </Table>
  )
}
