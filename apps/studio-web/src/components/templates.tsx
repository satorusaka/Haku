import type { ComponentProps, ReactNode } from 'react'
import { cn } from 'cn'
import { DialogContent } from '@studio/components/ui/dialog'
import { Skeleton } from '@studio/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@studio/components/ui/table'

export function PageInsets({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('min-w-0 px-4 md:px-7 lg:px-10', className)}>{children}</div>
}

type Column = { key: string; label: ReactNode; sort?: 'ascending' | 'descending'; className?: string }

export function FleetTable({ label, columns, desktop, mobile, loading, empty }: {
  label: string
  columns: readonly Column[]
  desktop?: ReactNode
  mobile?: ReactNode
  loading?: boolean
  empty?: ReactNode
}) {
  if (!loading && empty) return <PageInsets>{empty}</PageInsets>

  return (
    <section aria-label={label} aria-busy={loading} className="min-w-0">
      <div className="hidden md:block">
        <Table className="table-fixed border-y border-border-default">
          <TableHeader className="bg-surface-raised">
            <TableRow className="hover:bg-surface-raised">
              {columns.map(column => (
                <TableHead
                  key={column.key}
                  scope="col"
                  aria-sort={column.sort}
                  className={cn('h-14 font-mono text-studio-label text-text-secondary uppercase first:pl-7 last:pr-6 lg:first:pl-10 lg:last:pr-10', column.className)}
                >{column.label}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? Array.from({ length: 4 }, (_, index) => (
              <TableRow key={index} aria-hidden="true">
                {columns.map(column => <TableCell key={column.key} className="h-14 first:pl-7 lg:first:pl-10"><Skeleton className="h-4 w-3/5" /></TableCell>)}
              </TableRow>
            )) : desktop}
          </TableBody>
        </Table>
      </div>
      <ul aria-label={label} className="md:hidden">
        {loading ? Array.from({ length: 4 }, (_, index) => (
          <li key={index} aria-hidden="true" className="flex h-16 items-center gap-4 border-b border-border-default px-4"><Skeleton className="h-4 w-2/5" /><Skeleton className="ml-auto h-4 w-1/5" /></li>
        )) : mobile}
      </ul>
      {loading && <p className="sr-only" role="status">Loading {label.toLowerCase()}…</p>}
    </section>
  )
}

export function FleetRow({ children }: { children: ReactNode }) {
  return <TableRow className="h-14 hover:bg-state-hover [&>td]:min-w-0 [&>td]:first:pl-7 [&>td]:last:pr-6 lg:[&>td]:first:pl-10 lg:[&>td]:last:pr-10">{children}</TableRow>
}

export function DetailColumns({ main, side }: { main: ReactNode; side?: ReactNode }) {
  return (
    <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-6">{main}</div>
      {side && <div className="min-w-0 space-y-6">{side}</div>}
    </div>
  )
}

export function ResponsiveDialogContent({ className, ...props }: ComponentProps<typeof DialogContent>) {
  return <DialogContent className={cn('responsive-dialog', className)} {...props} />
}
