import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react"
import {
  ArrowRight02Icon,
  Logout01Icon,
  Moon02Icon,
  Notification02Icon as BellIcon,
  PanelLeftIcon as SidebarIcon,
  SunMoonIcon as ThemeIcon,
  Sun01Icon,
  ComputerIcon,
  Cancel01Icon as CloseIcon,
} from "@hugeicons/core-free-icons"
import { StudioIcon } from "@/components/haku/icon"
import { Link } from "react-router"
import { Button, buttonVariants } from "@/components/ui/button"
import { Drawer, DrawerPopup, DrawerTrigger, DrawerTitle, DrawerClose } from "@/components/ui/drawer"
import { Menu, MenuItem, MenuPopup, MenuPrimitive, MenuRadioGroup, MenuSeparator, MenuTrigger } from "@/components/ui/menu"
import { toggleVariants } from "@/components/ui/toggle"
import { Tooltip, TooltipPopup, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import { useTheme, type ThemePreference } from "@/theme/theme"
import { cn } from "@/lib/utils"
import { StatusBadge } from "./status-badge"
import { useMediaQuery } from "./use-media-query"
import { visibleNav, type NavGroup } from "./nav"
import mark from "./haku-mark.svg"

interface ShellProps {
  children: ReactNode
  groups: NavGroup[]
  role?: "owner" | "editor"
  preview?: boolean
  title: string
  workspace?: string
  parentCrumb?: { label: string; to: string }
  active?: string
  counts?: Record<string, number | undefined>
  account?: string
  accountSettings?: boolean
  status?: "online" | "offline" | "checking"
  showNotifications?: boolean
  /** The notification tray (bell + popover); replaces the server badge and the placeholder bell. */
  tray?: ReactNode
  onSignOut?: () => void
}

const preference = "haku.studio.sidebar"

export function Brand({ label }: { label?: string }) {
  return <span className="inline-flex items-center gap-2.5 text-base font-normal"><img src={mark} width="24" height="24" alt={label ? "" : "Haku"} />{label}</span>
}

const themeOptions = [
  { value: "light", label: "Light", icon: Sun01Icon },
  { value: "dark", label: "Dark", icon: Moon02Icon },
  { value: "system", label: "System", icon: ComputerIcon },
] as const

export function StudioPreferences({ account, accountSettings, onSignOut }: Pick<ShellProps, "account" | "accountSettings" | "onSignOut">) {
  const { preference, setTheme } = useTheme()
  const themeLabel = useId()
  return <Menu>
    <MenuTrigger render={<Button variant="outline" size="icon" className={cn("rounded-full before:hidden", account && "size-8 border-haku-divider bg-haku-raised font-mono text-xs font-normal text-haku-secondary shadow-none dark:bg-haku-raised")} aria-label="Studio preferences" />}>{account || <StudioIcon icon={ThemeIcon} />}</MenuTrigger>
    <MenuPopup align="end">
      {accountSettings && <MenuItem render={<Link to="/account" />}>
        <span className="flex-1">Account settings</span><StudioIcon icon={ArrowRight02Icon} />
      </MenuItem>}
      {onSignOut && <MenuItem onClick={onSignOut}><StudioIcon icon={Logout01Icon} />Sign out</MenuItem>}
      {(accountSettings || onSignOut) && <MenuSeparator />}
      {/* One row: the label, then icon-only options. They are menu radio items so arrow keys reach them with the rest of the menu. */}
      <div className="flex min-w-56 items-center gap-3 py-1 ps-2 pe-1">
        <span id={themeLabel} className="flex-1 text-sm text-muted-foreground">Theme</span>
        <MenuRadioGroup aria-labelledby={themeLabel} value={preference} onValueChange={value => setTheme(value as ThemePreference)} className="flex gap-0.5">
          {themeOptions.map(option => <MenuPrimitive.RadioItem key={option.value} value={option.value} closeOnClick={false} aria-label={option.label}
            className={cn(toggleVariants({ size: "sm" }), "size-8 text-muted-foreground data-highlighted:bg-accent/60 data-highlighted:text-foreground data-checked:bg-accent data-checked:text-foreground sm:size-8")}>
            <StudioIcon icon={option.icon} />
          </MenuPrimitive.RadioItem>)}
        </MenuRadioGroup>
      </div>
    </MenuPopup>
  </Menu>
}

/** The Studio top bar, shared by the app shell and the display editor. */
export function ShellHeader({ children }: { children: ReactNode }) {
  return <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center border-b border-haku-divider-subtle bg-shell pr-3 lg:pr-5">{children}</header>
}

/** The brand cell at the start of the top bar, divided from the breadcrumb. */
export function ShellBrand({ className, style, children }: { className?: string; style?: CSSProperties; children: ReactNode }) {
  return <div className={cn("relative flex shrink-0 px-[18px] after:absolute after:top-1/2 after:right-0 after:h-5 after:w-px after:-translate-y-1/2 after:bg-haku-divider", className)} style={style}>{children}</div>
}

/** How long the sidebar takes to collapse or expand; the top bar's brand cell moves with it. */
const sidebarMotion = "transition-[width] duration-200 ease-out motion-reduce:transition-none"
// Navigation keeps one layout in both states and animates it, so icons slide into the rail.
// The icon sits 12 px into a 40 px link either way: 10 px padding plus Coss's -2 px icon margin
// when expanded, 14 px when collapsed.
const navMotion = "duration-200 ease-out motion-reduce:transition-none"

export function ShellHeaderActions({ children }: { children: ReactNode }) {
  return <div className="ml-auto flex items-center gap-2">{children}</div>
}

export function ServerStatus({ status }: { status: "online" | "offline" | "checking" }) {
  return <span role="status"><StatusBadge tone={status === "online" ? "positive" : status === "offline" ? "danger" : "neutral"}>{status === "checking" ? "Checking" : "Server " + status}</StatusBadge></span>
}

export function AppShell({ children, groups, role = "editor", preview = false, title, workspace = "Haku", active, counts, account, accountSettings, status, showNotifications, tray, parentCrumb, onSignOut }: ShellProps) {
  const desktop = useMediaQuery("(min-width: 1024px)")
  const [open, setOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem(preference) === "collapsed" } catch { return false }
  })
  const countPrefix = useId()
  function toggle() { setCollapsed(value => !value) }
  useEffect(() => {
    try { localStorage.setItem(preference, collapsed ? "collapsed" : "expanded") } catch { /* Optional preference storage. */ }
  }, [collapsed])
  useEffect(() => {
    if (!desktop) return
    setOpen(false)
    function shortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "b") {
        event.preventDefault()
        toggle()
      }
    }
    window.addEventListener("keydown", shortcut)
    return () => window.removeEventListener("keydown", shortcut)
  }, [desktop])
  const rail = desktop && collapsed
  const brand = useRef<HTMLSpanElement>(null)
  const [brandWidth, setBrandWidth] = useState<number>()
  useLayoutEffect(() => {
    // Collapsed, the cell keeps the logo, 18 px before it, an 8 px gap, the 32 px collapse button and 8 px after it.
    if (desktop && brand.current) setBrandWidth(brand.current.offsetWidth + 18 + 8 + 32 + 8)
  }, [desktop])
  const width = rail ? "w-14" : "w-60"
  const navigation = <nav aria-label="Main" className="flex flex-1 flex-col gap-5 overflow-y-auto px-2 py-6">
    {visibleNav(groups, role, preview).map((group, index) => <section key={group.id} aria-label={group.label}>
      {/* The first group (Workspace) has no visible heading, so its first item sits at the top. */}
      {index > 0 && <div className={cn("grid transition-[grid-template-rows,opacity]", navMotion, rail ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr]")}>
        <h2 className="min-h-0 overflow-hidden whitespace-nowrap px-2.5 font-mono text-xs font-normal tracking-[0.1em] text-haku-tertiary uppercase">
          <span className="block pb-2">{group.label}</span>
        </h2>
      </div>}
      {group.items.map(item => {
        const count = counts?.[item.id]
        const countId = `${countPrefix}-${item.id}-count`
        const link = <Link to={item.to}
          aria-current={active === item.id ? "page" : undefined} aria-label={item.label}
          aria-describedby={count !== undefined ? countId : undefined}
          onClick={() => setOpen(false)} className={cn(buttonVariants({ variant: "ghost" }),
            "mb-0.5 flex justify-start overflow-hidden whitespace-nowrap text-sm font-normal text-haku-secondary transition-[width,height,padding] hover:text-haku-primary aria-[current=page]:bg-accent aria-[current=page]:text-active-tool",
            navMotion, rail ? "h-10 w-10 ps-3.5 pe-0 sm:h-10" : "h-8 w-full ps-2.5 pe-2.5",
          )}>
          <StudioIcon icon={item.icon} strokeWidth={1.5} aria-hidden />
          <span className={cn("transition-opacity", navMotion, rail && "opacity-0")}>{item.label}</span>
          {count !== undefined && <span id={countId} className={cn("ml-auto font-mono text-xs text-haku-tertiary transition-opacity", navMotion, rail && "opacity-0")}>{count}</span>}
        </Link>
        return <Tooltip key={item.id} disabled={!rail}>
          <TooltipTrigger render={link} />
          <TooltipPopup role="tooltip" side="right" sideOffset={10}>{count === undefined ? item.label : `${item.label} · ${count}`}</TooltipPopup>
        </Tooltip>
      })}
    </section>)}
  </nav>
  // The collapse button sits at the end of the top bar's brand cell, above the sidebar it controls.
  const toggleButton = <Button variant="ghost" size="icon-sm" aria-expanded={!rail}
    aria-label={rail ? "Expand sidebar" : "Collapse sidebar"} onClick={toggle} className="text-haku-secondary hover:text-haku-primary">
    <StudioIcon icon={SidebarIcon} strokeWidth={1.5} /></Button>
  return <div className="studio-shell-type flex min-h-dvh flex-col text-sm text-haku-primary">
    <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:bg-popover focus:p-2">Skip to content</a>
    <ShellHeader>
      {desktop ? <>
        <ShellBrand className={cn(sidebarMotion, "items-center justify-between gap-2 pe-2")} style={{ width: rail ? brandWidth : 240 }}><span ref={brand} className="inline-flex">{preview ? <Brand label="Haku" />
          : <Link to="/overview" aria-label="Haku, go to Overview" className="inline-flex rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"><Brand label="Haku" /></Link>}</span>
          <TooltipProvider delay={250}><Tooltip>
            <TooltipTrigger render={toggleButton} />
            <TooltipPopup role="tooltip" side="bottom" sideOffset={6}>{rail ? "Expand sidebar" : "Collapse sidebar"} · {/Mac|iP(hone|ad)/.test(navigator.platform) ? "⌘B" : "Ctrl+B"}</TooltipPopup>
          </Tooltip></TooltipProvider>
        </ShellBrand>
        <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 px-4 text-[13px]">
          {parentCrumb
            ? <Link to={parentCrumb.to} className="shrink-0 rounded-sm text-haku-secondary hover:underline focus-visible:ring-2 focus-visible:ring-ring">{parentCrumb.label}</Link>
            : <span className="truncate text-haku-secondary">{workspace}</span>}
          <span aria-hidden className="text-haku-tertiary">/</span>
          <span aria-current="page" className="truncate">{title}</span>
        </nav>
      </> : <>
        <Drawer open={open} onOpenChange={setOpen} position="left">
          <DrawerTrigger render={<Button variant="ghost" size="icon" className="ml-2 mr-2 size-10" aria-label="Open navigation" />}><StudioIcon icon={SidebarIcon} strokeWidth={1.5} /></DrawerTrigger>
          <DrawerPopup variant="straight" className="studio-shell-type w-[min(300px,90vw)] border-haku-divider bg-shell text-sm text-haku-primary shadow-none" backdropClassName="bg-black/60 backdrop-blur-none">
            <div className="flex h-14 shrink-0 items-center justify-between border-b border-haku-divider-subtle pl-[18px] pr-2">
              <DrawerTitle><Brand label="Haku" /></DrawerTitle>
              <DrawerClose render={<Button variant="ghost" size="icon" aria-label="Close navigation" />}><StudioIcon icon={CloseIcon} strokeWidth={1.5} /></DrawerClose>
            </div>{navigation}
          </DrawerPopup>
        </Drawer>
        <Brand label={workspace} />
      </>}
      <ShellHeaderActions>
        {tray}
        {!tray && desktop && status && <ServerStatus status={status} />}
        {!tray && showNotifications && <Button variant="ghost" size="icon" disabled aria-label="Notifications unavailable"><StudioIcon icon={BellIcon} strokeWidth={1.5} /></Button>}
        <StudioPreferences account={account} accountSettings={accountSettings} onSignOut={onSignOut} />
      </ShellHeaderActions>
    </ShellHeader>
    <div className="flex flex-1">
      {desktop && <TooltipProvider delay={250}><aside className={cn("sticky top-14 flex h-[calc(100dvh-3.5rem)] shrink-0 flex-col overflow-hidden border-r border-haku-divider", sidebarMotion, width)}>
        {navigation}
      </aside></TooltipProvider>}
      <main id="main" tabIndex={-1} className="min-w-0 flex-1 bg-haku-canvas">{children}</main>
    </div>
  </div>
}
