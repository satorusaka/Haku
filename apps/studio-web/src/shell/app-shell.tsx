import { useEffect, useState, type ReactNode } from "react"
import { Bell, Menu as MenuIcon, PanelLeft, SunMoon, X } from "lucide-react"
import { Link } from "react-router"
import { Button } from "@/components/ui/button"
import { Drawer, DrawerPopup, DrawerTrigger, DrawerTitle, DrawerClose } from "@/components/ui/drawer"
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "@/components/ui/menu"
import { useTheme } from "@/theme/theme"
import { cn } from "@/lib/utils"
import { useMediaQuery } from "./use-media-query"
import { visibleNav, type NavGroup } from "./nav"
import mark from "./mark.png"

interface ShellProps {
  children: ReactNode
  groups: NavGroup[]
  role?: "owner" | "editor"
  preview?: boolean
  title: string
  workspace?: string
  active?: string
  counts?: Record<string, number>
  account?: string
  status?: "online" | "offline" | "checking"
  showNotifications?: boolean
}

const preference = "haku.studio.sidebar"

function Brand({ label }: { label?: string }) {
  return <span className="inline-flex items-center gap-2.5 font-medium"><img src={mark} width="24" height="24" alt={label ? "" : "Haku"} />{label}</span>
}

export function AppShell({ children, groups, role = "editor", preview = false, title, workspace = "Haku", active, counts, account, status, showNotifications }: ShellProps) {
  const desktop = useMediaQuery("(min-width: 1024px)")
  const [open, setOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem(preference) === "collapsed" } catch { return false }
  })
  const { theme, setTheme } = useTheme()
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
  const width = rail ? "w-14" : "w-60"
  const navigation = <nav aria-label="Main" className="flex-1 overflow-y-auto px-2 py-3">
    {visibleNav(groups, role, preview).map(group => <section key={group.id} aria-label={group.label}>
      <h2 className={cn("h-10 px-2.5 pt-4 font-mono text-xs uppercase tracking-wider text-muted-foreground", rail && "sr-only")}>{group.label}</h2>
      {group.items.map(item => <Button key={item.id} render={<Link to={item.to} />} variant="ghost"
        aria-current={active === item.id ? "page" : undefined} aria-label={item.label} title={rail ? item.label : undefined}
        onClick={() => setOpen(false)} className={cn("mb-0.5 flex h-8 w-full justify-start font-normal aria-[current=page]:bg-accent", rail && "justify-center px-0")}>
        <item.icon aria-hidden />{!rail && <>{item.label}<span className="ml-auto font-mono text-xs text-muted-foreground">{counts?.[item.id]}</span></>}
      </Button>)}
    </section>)}
  </nav>
  return <div className="flex min-h-dvh flex-col">
    <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:z-50 focus:bg-popover focus:p-2">Skip to content</a>
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center border-b bg-shell pr-3 lg:pr-5">
      {desktop ? <>
        <div className={cn("relative flex shrink-0 px-[18px] after:absolute after:inset-y-0.5 after:right-0 after:border-r", width)}><Brand label={rail ? undefined : "Haku"} /></div>
        <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-2 px-4 text-sm"><span className="truncate text-muted-foreground">{workspace}</span><span aria-hidden>/</span><span aria-current="page">{title}</span></nav>
      </> : <>
        <Drawer open={open} onOpenChange={setOpen} position="left">
          <DrawerTrigger render={<Button variant="ghost" size="icon" className="ml-2 mr-2.5 size-10" aria-label="Open navigation" />}><MenuIcon /></DrawerTrigger>
          <DrawerPopup variant="straight" className="w-[min(300px,90vw)] bg-shell">
            <div className="flex h-14 shrink-0 items-center justify-between border-b pl-[18px] pr-2">
              <DrawerTitle><Brand label="Haku" /></DrawerTitle>
              <DrawerClose render={<Button variant="ghost" size="icon" aria-label="Close navigation" />}><X /></DrawerClose>
            </div>{navigation}
          </DrawerPopup>
        </Drawer>
        <Brand label={workspace} />
      </>}
      <div className="ml-auto flex items-center gap-2">
        {desktop && status && <span role="status" className="flex items-center gap-1.5 rounded border bg-muted px-2 py-0.5 font-mono text-xs uppercase"><i aria-hidden className={cn("h-3 w-0.5", status === "online" ? "bg-success" : status === "offline" ? "bg-destructive" : "bg-muted-foreground")} />{status === "checking" ? "Checking" : "Server "+status}</span>}
        {showNotifications && <Button variant="ghost" size="icon" disabled aria-label="Notifications unavailable"><Bell /></Button>}
        <Menu>
          <MenuTrigger render={<Button variant="outline" size="icon" className="rounded-full" aria-label="Studio preferences" />}>{account || <SunMoon />}</MenuTrigger>
          <MenuPopup align="end"><MenuItem onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>Switch to {theme === "dark" ? "light" : "dark"} theme</MenuItem></MenuPopup>
        </Menu>
      </div>
    </header>
    <div className="flex flex-1">
      {desktop && <aside className={cn("sticky top-14 flex h-[calc(100dvh-3.5rem)] shrink-0 flex-col", width)}>
        {navigation}
        <Button variant="ghost" className="m-2 self-start" aria-expanded={!rail} aria-label={rail ? "Expand sidebar" : "Collapse sidebar"} onClick={toggle}><PanelLeft />{!rail && "Collapse"}</Button>
      </aside>}
      <main id="main" tabIndex={-1} className="min-w-0 flex-1 bg-background lg:mr-2 lg:mb-2 lg:rounded-xl lg:border">{children}</main>
    </div>
  </div>
}
