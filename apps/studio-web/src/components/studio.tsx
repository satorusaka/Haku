import { useId, useRef } from 'react'
import type { ComponentProps, ReactNode } from 'react'
import { AlertCircleIcon, Copy01Icon, Search01Icon, Tv01Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { cn } from 'cn'
import { toast } from 'sonner'
import { Badge } from '@studio/components/ui/badge'
import { Button } from '@studio/components/ui/button'
import { Input } from '@studio/components/ui/input'
import { Tooltip, TooltipContent, TooltipTrigger } from '@studio/components/ui/tooltip'

const statusColors = {
  neutral: 'bg-border-control-hover',
  success: 'bg-status-success',
  warning: 'bg-status-warning',
  danger: 'bg-status-danger',
  info: 'bg-status-info',
  accent: 'bg-accent-solid',
}

export function StatusBadge({ children, tone = 'neutral' }: { children: string; tone?: keyof typeof statusColors }) {
  return (
    <Badge variant="outline" className="gap-1.5 rounded-badge border-border-default bg-surface-raised px-1.5 py-0.5 font-mono text-studio-caption tracking-wide text-text-primary uppercase">
      <span className={cn('h-2.5 w-0.5 shrink-0 rounded-badge', statusColors[tone])} aria-hidden="true" />
      <span className="truncate" title={children}>{children}</span>
    </Badge>
  )
}

export function IconButton({ label, shortcut, children, ...props }: ComponentProps<typeof Button> & { label: string; shortcut?: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<Button variant="ghost" size="icon" {...props} aria-label={label} />}>
        {children}
      </TooltipTrigger>
      <TooltipContent>{label}{shortcut}</TooltipContent>
    </Tooltip>
  )
}

export function KeyValueRow({ label, value, meta, mono = false }: { label: string; value: ReactNode; meta?: ReactNode; mono?: boolean }) {
  return (
    <div className="grid min-h-11 grid-cols-[minmax(0,min(38%,9rem))_minmax(0,1fr)] items-center gap-3 border-b border-border-subtle px-4 py-2 last:border-b-0">
      <dt className="truncate text-studio-small text-text-secondary" title={label}>{label}</dt>
      <dd className="flex min-w-0 items-center gap-3">
        <span className={cn('min-w-0 truncate', mono && 'font-mono text-studio-code')} title={typeof value === 'string' ? value : undefined}>{value}</span>
        {meta && <span className="min-w-0 truncate text-studio-caption text-text-secondary" title={typeof meta === 'string' ? meta : undefined}>{meta}</span>}
      </dd>
    </div>
  )
}

export function Card({ title, action, children, flatOnPhone }: { title: string; action?: ReactNode; children: ReactNode; flatOnPhone?: boolean }) {
  return (
    <section className={cn('min-w-0 rounded-panel border border-border-default bg-surface-panel', flatOnPhone && 'max-md:rounded-none max-md:border-0 max-md:bg-surface-canvas')}>
      <header className={cn('flex min-h-11 items-center justify-between gap-3 border-b border-border-default px-4 py-2', flatOnPhone && 'max-md:min-h-0 max-md:border-b-0 max-md:px-0')}>
        <h2 className={cn('line-clamp-2 text-studio-subheading', flatOnPhone && 'max-md:font-mono max-md:text-studio-label max-md:text-text-secondary max-md:uppercase')}>{title}</h2>
        {action}
      </header>
      {children}
    </section>
  )
}

export function CopyField({ label, value, disabled }: { label: string; value: string; disabled?: boolean }) {
  const input = useRef<HTMLInputElement>(null)
  const id = useId()

  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      toast.success(`${label} copied`)
    } catch {
      input.current?.focus()
      input.current?.select()
      toast.error(`Copy the selected ${label.toLowerCase()} manually.`)
    }
  }

  return (
    <div className="grid min-w-0 gap-2">
      <label className="font-mono text-studio-label text-text-secondary uppercase" htmlFor={id}>{label}</label>
      <span className="relative block min-w-0">
        <Input ref={input} id={id} readOnly value={value} disabled={disabled} className="truncate pr-10 font-mono text-studio-code" />
        <IconButton label={`Copy ${label.toLowerCase()}`} size="icon-sm" className="absolute inset-y-0 right-0.5 my-auto" disabled={disabled} onClick={() => void copy()}>
          <HugeiconsIcon icon={Copy01Icon} aria-hidden="true" />
        </IconButton>
      </span>
    </div>
  )
}

export function EmptyState({ kind = 'empty', title, description, action }: { kind?: 'empty' | 'no-results' | 'error'; title: string; description: string; action?: ReactNode }) {
  const icon = kind === 'empty' ? Tv01Icon : kind === 'no-results' ? Search01Icon : AlertCircleIcon
  return (
    <section className="flex min-h-52 flex-col items-center justify-center gap-3 px-6 py-10 text-center">
      <span className="grid size-10 place-items-center rounded-panel border border-border-default bg-surface-raised text-text-secondary">
        <HugeiconsIcon icon={icon} size={20} aria-hidden="true" />
      </span>
      <h2 className="mt-2 line-clamp-2 text-studio-subheading">{title}</h2>
      <p className="max-w-prose text-studio-small text-text-secondary">{description}</p>
      {action && <div className="mt-2">{action}</div>}
    </section>
  )
}

export function PageHeader({ breadcrumb, title, description, actions }: { breadcrumb?: ReactNode; title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="grid min-w-0 gap-3 md:grid-cols-[minmax(0,1fr)_auto] md:items-start">
      <div className="min-w-0 space-y-1.5">
        {breadcrumb && <nav aria-label="Page location" className="truncate text-studio-small text-text-secondary">{breadcrumb}</nav>}
        <h1 className="line-clamp-2 text-studio-title" title={title}>{title}</h1>
        {description && <p className="text-studio-body text-text-secondary md:truncate">{description}</p>}
      </div>
      {actions && <div className="flex min-w-0 flex-wrap items-center gap-2 md:justify-end">{actions}</div>}
    </header>
  )
}

export function Toolbar({ filters, search, actions }: { filters?: ReactNode; search?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      {filters}
      {search}
      {actions && <div className="ml-auto flex min-w-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function MobileListRow({ name, meta, status, actions }: { name: ReactNode; meta: string; status?: ReactNode; actions?: ReactNode }) {
  return (
    <li className="flex min-h-16 min-w-0 items-center gap-3 border-b border-border-default px-4">
      <div className="min-w-0 flex-1">
        <div className="truncate text-studio-body">{name}</div>
        {meta && <p className="truncate text-studio-small text-text-secondary" title={meta}>{meta}</p>}
      </div>
      {status}
      {actions}
    </li>
  )
}
