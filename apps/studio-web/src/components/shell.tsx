import { useId, useState } from 'react'
import type { ReactNode } from 'react'
import {
  Activity01Icon, DashboardSquare01Icon, Home01Icon, Image01Icon, Moon02Icon, Notification03Icon,
  PackageIcon, PanelLeftIcon, Plug01Icon, Settings01Icon, Sun03Icon, Tv01Icon, UserMultiple02Icon, WorkflowSquare01Icon,
} from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { cn } from 'cn'
import { IconButton, StatusBadge } from '@studio/components/studio'
import { Button } from '@studio/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@studio/components/ui/dropdown-menu'
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@studio/components/ui/sheet'
import { Toaster } from '@studio/components/ui/sonner'
import { TooltipProvider } from '@studio/components/ui/tooltip'
import brandMark from '@studio/assets/haku-mark.svg'
import { readTheme, saveTheme } from '@studio/theme'

type Role = 'owner' | 'editor'
export type StudioAccount = { username: string; role: Role }

const groups = [
  { name: 'Workspace', links: [
    { name: 'Overview', icon: DashboardSquare01Icon },
    { name: 'Displays', icon: Tv01Icon },
    { name: 'Spaces', icon: Home01Icon },
    { name: 'Backgrounds', icon: Image01Icon },
  ] },
  { name: 'Connect', links: [
    { name: 'Integrations', icon: Plug01Icon, ownerOnly: true },
    { name: 'Context rules', icon: WorkflowSquare01Icon, ownerOnly: true },
    { name: 'Extensions', icon: PackageIcon, ownerOnly: true },
  ] },
  { name: 'Administration', links: [
    { name: 'People', icon: UserMultiple02Icon, ownerOnly: true },
    { name: 'Activity', icon: Activity01Icon, ownerOnly: true },
    { name: 'Settings', icon: Settings01Icon, ownerOnly: true },
  ] },
] as const

export function Brand({ name = 'Haku' }: { name?: string }) {
  return <span className="flex min-w-0 items-center gap-2.5 text-studio-subheading"><img src={brandMark} width={24} height={24} alt="" className="shrink-0" /><span className="truncate">{name}</span></span>
}

function Navigation({ role, displaysHref, displayCount, fixture, compact }: { role: Role; displaysHref: string; displayCount?: number; fixture: boolean; compact?: boolean }) {
  return (
    <nav aria-label="Studio navigation" className="space-y-4 px-2 py-6">
      {groups.map(group => {
        const links = group.links.filter(link => (fixture || link.name === 'Displays') && (role === 'owner' || !('ownerOnly' in link)))
        if (!links.length) return null
        return (
          <section key={group.name} aria-label={group.name}>
            <p className={cn('mb-1 px-2.5 font-mono text-studio-label text-text-secondary uppercase', compact && 'sr-only')}>{group.name}</p>
            <ul className="space-y-0.5">
              {links.map(link => {
                const active = link.name === 'Displays'
                const className = cn('flex min-h-8 items-center gap-2.5 rounded-control px-2.5 text-studio-small', compact && 'justify-center px-0', active ? 'bg-state-selected text-text-primary' : 'text-text-secondary')
                const content = <>
                  <HugeiconsIcon icon={link.icon} size={16} className={cn('shrink-0', active && 'text-accent-text')} aria-hidden="true" />
                  <span className={cn('min-w-0 truncate', compact && 'sr-only')}>{link.name}</span>
                  {active && displayCount !== undefined && !compact && <span className="ml-auto text-studio-caption text-text-secondary">{displayCount}</span>}
                </>
                return (
                  <li key={link.name}>
                    {active ? <a href={displaysHref} className={cn(className, 'hover:bg-state-hover')} aria-current="page" title={compact ? link.name : undefined}>{content}</a>
                      : <span className={className} title={compact ? link.name : undefined}>{content}</span>}
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}
    </nav>
  )
}

export function OwnerAction({ role, children, ...props }: React.ComponentProps<typeof Button> & { role: Role }) {
  const description = useId()
  if (role === 'owner') return <Button {...props}>{children}</Button>
  return (
    <span className="group/permission relative inline-flex">
      <Button type="button" aria-disabled="true" aria-describedby={description} aria-label={typeof children === 'string' ? `${children}. Ask the Owner.` : undefined} variant="secondary" className="cursor-default opacity-65" onClick={event => event.currentTarget.focus()}>{children}</Button>
      <span id={description} role="tooltip" className="pointer-events-none absolute top-full right-0 z-10 mt-1 w-max max-w-48 rounded-control bg-foreground px-2 py-1 text-studio-caption text-background opacity-0 group-hover/permission:opacity-100 group-focus-within/permission:opacity-100">Ask the Owner</span>
    </span>
  )
}

type StudioShellProps = {
  account: StudioAccount
  children: ReactNode
  displaysHref: string
  displayCount?: number
  pageName?: string
  editorTitle?: string
  health?: 'ready' | 'unavailable'
  fixture?: boolean
  onSignOut?: () => void
}

export function StudioShell({ account, children, displaysHref, displayCount, pageName = 'Displays', editorTitle, health, fixture = false, onSignOut }: StudioShellProps) {
  const [collapsed, setCollapsed] = useState(false)
  const [theme, setTheme] = useState(readTheme)
  const accountName = account.username.trim().slice(0, 2).toUpperCase()
  const workspace = fixture ? 'Home lab' : 'Haku'
  const navigation = { role: account.role, displaysHref, displayCount, fixture }

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark'
    saveTheme(next)
    setTheme(next)
  }

  return (
    <TooltipProvider>
      <div className="min-h-dvh bg-surface-canvas">
        <a href="#studio-content" className="sr-only z-50 focus:not-sr-only focus:absolute focus:m-2 focus:rounded-control focus:bg-surface-panel focus:p-2">Skip to content</a>
        <header className="sticky top-0 z-20 flex h-14 min-w-0 items-center gap-3 border-b border-border-default bg-surface-canvas px-4 md:gap-4">
          {!editorTitle && (
            <div className="md:hidden">
              <Sheet>
                <SheetTrigger render={<Button variant="ghost" size="icon-lg" aria-label="Open navigation" />}><HugeiconsIcon icon={PanelLeftIcon} size={20} aria-hidden="true" /></SheetTrigger>
                <SheetContent side="left" className="gap-0 border-sidebar-border bg-surface-sidebar data-[side=left]:w-[min(300px,calc(100%-48px))]">
                  <SheetTitle className="flex h-14 items-center border-b border-border-default px-4"><Brand /></SheetTitle>
                  <Navigation {...navigation} />
                </SheetContent>
              </Sheet>
            </div>
          )}
          <div className={cn('flex min-w-0 items-center justify-between gap-1', !editorTitle && (collapsed ? 'md:w-24' : 'md:w-40 lg:w-52'))}>
            <div className={editorTitle ? undefined : 'hidden md:block'}><Brand /></div>
            {!editorTitle && <div className="min-w-0 md:hidden"><Brand name={workspace} /></div>}
            {!editorTitle && <div className="hidden shrink-0 md:block">
              <IconButton label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}>
                <HugeiconsIcon icon={PanelLeftIcon} aria-hidden="true" />
              </IconButton>
            </div>}
          </div>
          <span className={cn('min-w-0 truncate border-l border-border-default pl-4 text-studio-small', !editorTitle && 'hidden md:block')}>
            {editorTitle ?? <><span className="text-text-secondary">{workspace} / </span>{pageName}</>}
          </span>
          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            {health && <span className="hidden whitespace-nowrap sm:block"><StatusBadge tone={health === 'ready' ? 'success' : 'warning'}>{health === 'ready' ? 'Server ready' : 'Unavailable'}</StatusBadge></span>}
            {fixture && <IconButton label="Notifications"><HugeiconsIcon icon={Notification03Icon} aria-hidden="true" /></IconButton>}
            <DropdownMenu>
              <DropdownMenuTrigger render={<Button variant="secondary" size="icon" aria-label="Account menu" className="rounded-full font-mono text-studio-caption" />}>
                {accountName}
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="min-w-40">
                <DropdownMenuLabel className="truncate">{account.username}</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={toggleTheme}>
                  <HugeiconsIcon icon={theme === 'dark' ? Sun03Icon : Moon02Icon} aria-hidden="true" />
                  {theme === 'dark' ? 'Use light theme' : 'Use dark theme'}
                </DropdownMenuItem>
                {onSignOut && <DropdownMenuItem onClick={onSignOut}>Sign out</DropdownMenuItem>}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>
        <div className="flex min-w-0">
          {!editorTitle && (
            <aside className={cn('sticky top-14 hidden h-[calc(100dvh-3.5rem)] shrink-0 overflow-y-auto border-r border-sidebar-border bg-surface-sidebar md:block', collapsed ? 'w-16' : 'w-48 lg:w-60')}>
              <Navigation {...navigation} compact={collapsed} />
            </aside>
          )}
          <main id="studio-content" tabIndex={-1} className="min-w-0 flex-1 outline-none">{children}</main>
        </div>
      </div>
      <Toaster theme={theme} />
    </TooltipProvider>
  )
}
