import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react"
import {
  ArrowRight02Icon,
  Logout01Icon,
  Moon02Icon,
  PanelLeftIcon as SidebarIcon,
  SunMoonIcon as ThemeIcon,
  Sun01Icon,
  UserCircleIcon,
  ComputerIcon,
  Cancel01Icon as CloseIcon,
  InformationCircleIcon,
  ArrowRight01Icon as ChevronRightIcon,
} from "@hugeicons/core-free-icons"
import { Avatar } from "@/components/haku/avatar"
import { StudioIcon } from "@/components/haku/icon"
import { Link } from "react-router"
import { Button } from "@/components/ui/button"
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from "@/components/ui/breadcrumb"
import { Collapsible, CollapsiblePanel, CollapsibleTrigger } from "@/components/ui/collapsible"
import { Kbd } from "@/components/ui/kbd"
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupLabel, SidebarHeader, SidebarMenu, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem,
  SidebarMenuSub, SidebarMenuSubButton, SidebarMenuSubItem, SidebarProvider, useSidebar,
} from "@/components/ui/sidebar"
import { Menu, MenuGroup, MenuGroupLabel, MenuItem, MenuLinkItem, MenuPopup, MenuPrimitive, MenuRadioGroup, MenuSeparator, MenuTrigger } from "@/components/ui/menu"
import { toggleVariants } from "@/components/ui/toggle"
import { Tooltip, TooltipPopup, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip"
import type { SessionAccount } from "@/session/session"
import { useTheme, type ThemePreference } from "@/theme/theme"
import { cn } from "@/lib/utils"
import { visibleNav, type NavGroup, type NavItem } from "./nav"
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
  /** Shows About at the foot of the sidebar, marked when a newer Haku is out. */
  about?: { update: boolean }
  account?: Pick<SessionAccount, "username" | "role">
  accountSettings?: boolean
  /** The notification tray (bell and popover) beside the account menu. */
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
    <MenuTrigger render={<Button variant="outline" size="icon" className={cn("rounded-full before:hidden", account && "size-8 border-0 bg-transparent p-0 shadow-none dark:bg-transparent")} aria-label="Studio preferences" />}>{account ? <Avatar username={account.username} /> : <StudioIcon icon={ThemeIcon} />}</MenuTrigger>
    <MenuPopup align="end">
      {account && <>
        <div className="flex max-w-64 items-center gap-2.5 px-2 pt-1.5 pb-2">
          <Avatar username={account.username} size={36} />
          <div className="min-w-0 leading-tight">
            <p className="truncate text-sm font-medium">{account.username}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">{account.role === "owner" ? "Owner" : "Editor"}</p>
          </div>
        </div>
        <MenuSeparator />
      </>}
      {accountSettings && <MenuItem render={<Link to="/account" />}>
        <StudioIcon icon={UserCircleIcon} /><span className="flex-1">Account settings</span><StudioIcon icon={ArrowRight02Icon} />
      </MenuItem>}
      {onSignOut && <MenuItem onClick={onSignOut}><StudioIcon icon={Logout01Icon} />Sign out</MenuItem>}
      {(accountSettings || onSignOut) && <MenuSeparator />}
      {/* One row: the label, then icon-only options. They are menu radio items so arrow keys reach them with the rest of the menu. */}
      <div className="flex min-w-56 items-center gap-2 py-1 ps-2 pe-1">
        <StudioIcon icon={ThemeIcon} className="-mx-0.5 size-4.5 shrink-0 opacity-80 sm:size-4" />
        <span id={themeLabel} className="flex-1 text-base sm:text-sm">Theme</span>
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

/** How long the sidebar takes to collapse or expand, matching the coss Sidebar; the top bar's brand cell moves with it. */
const sidebarMotion = "transition-[width] duration-200 ease-(--haku-sidebar-ease) motion-reduce:transition-none"

// Rail items follow the sidebar's width instead of snapping to a 32 px square on their own timing, so each label is
// clipped by the narrowing rail and fades, rather than squashing into an ellipsis ahead of it.
const railItem = cn(
  "text-haku-secondary hover:text-haku-primary data-[active=true]:font-normal data-[active=true]:text-haku-primary",
  "group-data-[collapsible=icon]:h-8! group-data-[collapsible=icon]:w-full! group-data-[collapsible=icon]:min-w-8",
  "[&>span:last-child]:text-clip! [&>span:last-child]:transition-opacity [&>span:last-child]:duration-150 group-data-[collapsible=icon]:[&>span:last-child]:opacity-0 motion-reduce:[&>span:last-child]:transition-none",
)

export function ShellHeaderActions({ children }: { children: ReactNode }) {
  return <div className="ml-auto flex items-center gap-2">{children}</div>
}

/**
 * A section with its own pages (Extensions): the row opens and closes the list, like a disclosure, and the pages slide
 * out under it on a guide line. In the icon rail the list slides shut, and the pages open in a menu beside the icon.
 */
function NavSection({ item, active, counts, rail, open, onOpenChange, onNavigate }: {
  item: NavItem; active?: string; counts?: Record<string, number | undefined>; rail: boolean
  open: boolean; onOpenChange: (open: boolean) => void; onNavigate: () => void
}) {
  const inside = active === item.id || Boolean(active?.startsWith(item.id + "/"))
  const face = <>
    <StudioIcon icon={item.icon} strokeWidth={1.5} aria-hidden />
    <span className="flex flex-1 items-center justify-between">{item.label}
      <StudioIcon icon={ChevronRightIcon} size={16} strokeWidth={1.5} aria-hidden
        className={cn("text-haku-tertiary transition-transform duration-200 ease-(--haku-sidebar-ease) motion-reduce:transition-none", open && "rotate-90")} />
    </span>
  </>
  return <Collapsible open={open && !rail} onOpenChange={onOpenChange} render={<SidebarMenuItem />}>
    {rail ? <NavSectionMenu item={item} active={active} counts={counts} inside={inside} onNavigate={onNavigate}>{face}</NavSectionMenu>
      : <CollapsibleTrigger render={<SidebarMenuButton className={cn(railItem, inside && !open && "text-haku-primary")} />}>{face}</CollapsibleTrigger>}
    <CollapsiblePanel className="ease-(--haku-sidebar-ease) transition-[height,opacity] data-ending-style:opacity-0 data-starting-style:opacity-0">
      {/* Laid out at its full width while the sidebar narrows, so the labels don't squash on the way out. */}
      <SidebarMenuSub aria-label={item.label} className="mx-[18px] me-0 mt-0.5 gap-0.5 border-haku-divider ps-3 pe-0 group-data-[collapsible=icon]:flex">
        {item.children!.map(child => {
          const count = counts?.[child.id]
          return <SidebarMenuSubItem key={child.id}>
            <SidebarMenuSubButton isActive={active === child.id} className="h-8 text-haku-secondary focus-visible:ring-inset hover:text-haku-primary group-data-[collapsible=icon]:flex data-[active=true]:text-haku-primary sm:h-8"
              render={<Link to={child.to} aria-current={active === child.id ? "page" : undefined} onClick={onNavigate} />}>
              <span className="flex-1">{child.label}</span>
              {count ? <span className="font-mono text-xs text-haku-tertiary motion-safe:animate-appear" aria-label={`${count}`}>{count}</span> : null}
            </SidebarMenuSubButton>
          </SidebarMenuSubItem>
        })}
      </SidebarMenuSub>
    </CollapsiblePanel>
  </Collapsible>
}

/** A section's pages in the icon rail: a menu that opens on hover, click or the keyboard, headed by the section's name. */
function NavSectionMenu({ item, active, counts, inside, onNavigate, children }: {
  item: NavItem; active?: string; counts?: Record<string, number | undefined>; inside: boolean; onNavigate: () => void; children: ReactNode
}) {
  return <Menu modal={false}>
    <MenuTrigger openOnHover delay={100} closeDelay={100} aria-label={item.label}
      render={<SidebarMenuButton isActive={inside} className={cn(railItem, "data-popup-open:bg-sidebar-accent data-popup-open:text-haku-primary")} />}>{children}</MenuTrigger>
    <MenuPopup side="right" align="start" sideOffset={10} className="min-w-44">
      <MenuGroup>
        <MenuGroupLabel>{item.label}</MenuGroupLabel>
        {item.children!.map(child => {
          const count = counts?.[child.id]
          const current = active === child.id
          return <MenuLinkItem key={child.id} className={cn("text-haku-secondary", current && "bg-accent text-haku-primary")}
            render={<Link to={child.to} aria-current={current ? "page" : undefined} onClick={onNavigate} />}>
            <span className="flex-1">{child.label}</span>
            {count ? <span className="font-mono text-xs text-haku-tertiary" aria-label={`${count}`}>{count}</span> : null}
          </MenuLinkItem>
        })}
      </MenuGroup>
    </MenuPopup>
  </Menu>
}

const sectionsPreference = "haku.studio.sidebar.sections"

/** Which sections are open, remembered across visits. Going to a page inside a closed one opens it. */
function useOpenSections(active: string | undefined) {
  const [open, setOpen] = useState<string[]>(() => {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(sectionsPreference) ?? "[]")
      return Array.isArray(saved) ? saved.filter(id => typeof id === "string") : []
    } catch { return [] }
  })
  const section = active?.includes("/") ? active.slice(0, active.indexOf("/")) : undefined
  const [entered, setEntered] = useState<string>()
  if (section !== entered) {
    setEntered(section)
    if (section && !open.includes(section)) setOpen([...open, section])
  }
  useEffect(() => {
    try { localStorage.setItem(sectionsPreference, JSON.stringify(open)) } catch { /* Optional preference storage. */ }
  }, [open])
  return [open, (id: string, next: boolean) => setOpen(current => next ? [...current.filter(item => item !== id), id] : current.filter(item => item !== id))] as const
}

export function AppShell(props: ShellProps) {
  // The coss Sidebar keeps the open state; Studio remembers it across visits in local storage.
  const [open, setOpen] = useState(() => {
    try { return localStorage.getItem(preference) !== "collapsed" } catch { return true }
  })
  useEffect(() => {
    try { localStorage.setItem(preference, open ? "expanded" : "collapsed") } catch { /* Optional preference storage. */ }
  }, [open])
  return <SidebarProvider open={open} onOpenChange={setOpen} className="studio-shell-type min-h-dvh flex-col text-sm text-haku-primary"
    style={{ "--sidebar-width": "15rem" } as CSSProperties}>
    <Shell {...props} />
  </SidebarProvider>
}

const shortcut = () => /Mac|iP(hone|ad)/.test(navigator.platform) ? "⌘B" : "Ctrl+B"

function Shell({ children, groups, role = "editor", preview = false, title, workspace = "Haku", active, counts, about, account, accountSettings, tray, parentCrumb, onSignOut }: ShellProps) {
  const { isMobile, state, toggleSidebar, setOpenMobile } = useSidebar()
  const rail = !isMobile && state === "collapsed"
  const [openSections, setSectionOpen] = useOpenSections(active)
  const countPrefix = useId()
  const brand = useRef<HTMLSpanElement>(null)
  const [brandWidth, setBrandWidth] = useState<number>()
  useLayoutEffect(() => {
    // Collapsed, the cell keeps the logo, 18 px before it, an 8 px gap, the 32 px collapse button and 8 px after it.
    if (!isMobile && brand.current) setBrandWidth(brand.current.offsetWidth + 18 + 8 + 32 + 8)
  }, [isMobile])
  const navigation = <SidebarContent><nav aria-label="Main" className="flex flex-col gap-3 py-4">
    {visibleNav(groups, role, preview).map((group, index) => <SidebarGroup key={group.id} role="group" aria-label={group.label} className="py-0">
      {/* The first group (Workspace) has no visible heading, so its first item sits at the top. */}
      {index > 0 && <SidebarGroupLabel render={<h2 />} className="group-data-[collapsible=icon]:pointer-events-none group-data-[collapsible=icon]:mt-0 font-mono font-normal tracking-[0.1em] text-haku-tertiary uppercase">{group.label}</SidebarGroupLabel>}
      <SidebarMenu className="gap-0.5">
        {group.items.map(item => item.children
          ? <NavSection key={item.id} item={item} active={active} counts={counts} rail={rail} onNavigate={() => setOpenMobile(false)}
            open={openSections.includes(item.id)} onOpenChange={next => setSectionOpen(item.id, next)} />
          : (() => {
          const count = counts?.[item.id]
          const countId = `${countPrefix}-${item.id}-count`
          const current = active === item.id || Boolean(active?.startsWith(item.id + "/"))
          return <SidebarMenuItem key={item.id}>
            <SidebarMenuButton isActive={current} tooltip={{ role: "tooltip", sideOffset: 10, children: count === undefined ? item.label : `${item.label} · ${count}` }}
              render={<Link to={item.to} aria-current={active === item.id ? "page" : undefined} aria-label={item.label}
                aria-describedby={count !== undefined ? countId : undefined} onClick={() => setOpenMobile(false)} />}
              className={railItem}>
              <StudioIcon icon={item.icon} strokeWidth={1.5} aria-hidden />
              <span>{item.label}</span>
            </SidebarMenuButton>
            {count !== undefined && <SidebarMenuBadge id={countId} className="font-mono font-normal text-haku-tertiary motion-safe:animate-appear transition-opacity duration-150 group-data-[collapsible=icon]:flex group-data-[collapsible=icon]:opacity-0 motion-reduce:transition-none">{count}</SidebarMenuBadge>}
          </SidebarMenuItem>
        })())}
      </SidebarMenu>
    </SidebarGroup>)}
  </nav></SidebarContent>
  // The collapse button sits at the end of the top bar's brand cell, above the sidebar it controls.
  const toggleButton = <Button variant="ghost" size="icon-sm" aria-expanded={!rail} aria-keyshortcuts="Meta+B Control+B"
    aria-label={rail ? "Expand sidebar" : "Collapse sidebar"} onClick={toggleSidebar} className="text-haku-secondary hover:text-haku-primary">
    <StudioIcon icon={SidebarIcon} strokeWidth={1.5} /></Button>
  return <>
    <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:bg-popover focus:p-2">Skip to content</a>
    <ShellHeader>
      {!isMobile ? <>
        <ShellBrand className={cn(sidebarMotion, "items-center justify-between gap-2 pe-2")} style={{ width: rail ? brandWidth : 240 }}><span ref={brand} className="inline-flex">{preview ? <Brand label="Haku" />
          : <Link to="/overview" aria-label="Haku, go to Overview" className="inline-flex rounded-md focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"><Brand label="Haku" /></Link>}</span>
          <TooltipProvider delay={250}><Tooltip>
            <TooltipTrigger render={toggleButton} />
            <TooltipPopup role="tooltip" side="bottom" sideOffset={6}>{rail ? "Expand sidebar" : "Collapse sidebar"} <Kbd className="ms-1">{shortcut()}</Kbd></TooltipPopup>
          </Tooltip></TooltipProvider>
        </ShellBrand>
        <Breadcrumb aria-label="Breadcrumb" className="min-w-0 px-4">
          <BreadcrumbList className="flex-nowrap gap-2 text-[13px] sm:gap-2">
            <BreadcrumbItem className="shrink-0">{parentCrumb
              ? <BreadcrumbLink render={<Link to={parentCrumb.to} />} className="text-haku-secondary hover:underline">{parentCrumb.label}</BreadcrumbLink>
              : <span className="truncate text-haku-secondary">{workspace}</span>}</BreadcrumbItem>
            <BreadcrumbSeparator className="text-haku-tertiary">/</BreadcrumbSeparator>
            <BreadcrumbItem className="min-w-0"><BreadcrumbPage className="truncate">{title}</BreadcrumbPage></BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
      </> : <>
        <Button variant="ghost" size="icon" className="ml-2 mr-2 size-10" aria-label="Open navigation" onClick={toggleSidebar}>
          <StudioIcon icon={SidebarIcon} strokeWidth={1.5} />
        </Button>
        <Brand label={workspace} />
      </>}
      <ShellHeaderActions>
        {tray}
        <StudioPreferences account={account} accountSettings={accountSettings} onSignOut={onSignOut} />
      </ShellHeaderActions>
    </ShellHeader>
    <div className="flex flex-1">
      {/* Below the top bar on wide screens; on phones the coss Sidebar is a sheet with the brand and a close button. */}
      <TooltipProvider delay={250}>
        <Sidebar collapsible="icon" className="top-14 h-[calc(100svh-3.5rem)] group-data-[side=left]:border-haku-divider">
          {isMobile && <SidebarHeader className="h-14 shrink-0 flex-row items-center justify-between border-b border-haku-divider-subtle py-0 pl-[18px] pr-2">
            <Brand label="Haku" />
            <Button variant="ghost" size="icon" aria-label="Close navigation" onClick={() => setOpenMobile(false)}><StudioIcon icon={CloseIcon} strokeWidth={1.5} /></Button>
          </SidebarHeader>}
          {navigation}
          {about && <SidebarFooter className="border-t border-haku-divider-subtle"><SidebarMenu><SidebarMenuItem>
            <SidebarMenuButton isActive={active === "about"} className={railItem}
              tooltip={{ role: "tooltip", sideOffset: 10, children: about.update ? "About · Update available" : "About" }}
              render={<Link to="/about" aria-current={active === "about" ? "page" : undefined} onClick={() => setOpenMobile(false)} />}>
              <StudioIcon icon={InformationCircleIcon} strokeWidth={1.5} aria-hidden />
              <span className="flex flex-1 items-center justify-between">About{about.update && <span className="flex items-center gap-2 text-xs text-haku-secondary">
                <span aria-hidden className="size-1.5 rounded-full bg-warning" />Update</span>}</span>
            </SidebarMenuButton>
          </SidebarMenuItem></SidebarMenu></SidebarFooter>}
        </Sidebar>
      </TooltipProvider>
      <main id="main" tabIndex={-1} className="min-w-0 flex-1 bg-haku-canvas outline-none">{children}</main>
    </div>
  </>
}
