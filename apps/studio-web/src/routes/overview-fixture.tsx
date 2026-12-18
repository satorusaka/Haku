import { useState, type ReactNode } from "react"
import { useSearchParams } from "react-router"
import {
  Edit02Icon, Settings02Icon, MoreHorizontalIcon, LinkOffIcon, Tv02Icon as DisplayIcon, ArrowRight02Icon,
  Copy01Icon, Home01Icon, WifiDisconnected01Icon, CloudUploadIcon, PencilEdit02Icon, FolderTransferIcon, Delete02Icon, RefreshIcon,
} from "@hugeicons/core-free-icons"
import { StudioIcon } from "@/components/haku/icon"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "@/components/ui/menu"
import { OTPField, OTPFieldInput, OTPFieldSeparator } from "@/components/ui/otp-field"
import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs"
import { NotificationTray } from "@/features/notifications/notification-tray"
import { cn } from "@/lib/utils"
import { AppShell } from "@/shell/app-shell"
import { navGroups } from "@/shell/nav"
import { useMediaQuery } from "@/shell/use-media-query"

// Mock: a redesigned display overview (not wired to the server).
// /__overview?state=online|offline|unpaired
type State = "online" | "offline" | "unpaired"
const pages = [
  { id: "home", name: "Weather", image: "weather", home: true },
  { id: "clock", name: "Clock", image: "clock" },
  { id: "media", name: "Now playing", image: "media" },
  { id: "week", name: "This week", image: "week" },
]
const img = (name: string) => `${import.meta.env.BASE_URL}__mock/${name}.png`
const label = "font-mono text-[11px] tracking-[0.1em] text-haku-tertiary uppercase"

export default function OverviewFixture() {
  const [query] = useSearchParams()
  const state = (query.get("state") as State) ?? "online"
  const groups = navGroups.map(group => ({ ...group, items: group.items.map(item => ({ ...item, to: "/__overview" })) }))
  return <AppShell groups={groups} role="owner" preview active="displays" title="Living room" workspace="Home lab"
    parentCrumb={{ label: "Displays", to: "/__overview" }} counts={{ displays: 3 }} account="JI"
    tray={<NotificationTray items={[]} />}>
    <Overview state={state} />
  </AppShell>
}

function StatusPill({ state }: { state: State }) {
  const tone = state === "online" ? "bg-haku-positive" : state === "offline" ? "bg-warning" : "bg-haku-tertiary"
  const text = state === "online" ? "Online · seen just now" : state === "offline" ? "Offline · last seen 2:02 PM" : "No screen yet"
  return <span className="inline-flex items-center gap-2 rounded-full border border-haku-divider bg-haku-raised px-2.5 py-1 text-xs text-haku-secondary">
    <span aria-hidden className={cn("size-1.5 rounded-full", tone, state === "online" && "shadow-[0_0_0_3px] shadow-haku-positive/20")} />{text}
  </span>
}

function Overview({ state }: { state: State }) {
  const phone = useMediaQuery("(width < 640px)")
  const [showing, setShowing] = useState(state === "unpaired" ? "home" : "clock")
  const current = pages.find(page => page.id === showing)!
  return <div className="px-4 pt-4 pb-10 sm:px-6 lg:px-10 lg:pt-7">
    <header className="mb-5 flex flex-wrap items-start justify-between gap-4">
      <div className="grid min-w-0 gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl leading-8 font-normal">Living room</h1>
          <StatusPill state={state} />
        </div>
        <p className="text-sm text-haku-secondary">Home · 1344 × 840 landscape · 13 × 8 grid · 4 pages</p>
      </div>
      <div className="flex shrink-0 gap-2">
        <Button variant="outline"><StudioIcon icon={Settings02Icon} />Settings</Button>
        <Button variant="jade"><StudioIcon icon={Edit02Icon} />Open editor</Button>
        <Menu>
          <MenuTrigger render={<Button variant="outline" size="icon" aria-label="More actions" />}><StudioIcon icon={MoreHorizontalIcon} /></MenuTrigger>
          <MenuPopup align="end">
            <MenuItem><StudioIcon icon={PencilEdit02Icon} />Rename</MenuItem>
            <MenuItem><StudioIcon icon={FolderTransferIcon} />Move to another Space</MenuItem>
            <MenuSeparator />
            <MenuItem variant="destructive"><StudioIcon icon={Delete02Icon} />Retire display…</MenuItem>
          </MenuPopup>
        </Menu>
      </div>
    </header>
    <Tabs defaultValue="overview">
      <div className="border-b border-haku-divider-subtle">
        <TabsList variant="underline" aria-label="Display details">
          <TabsTab value="overview">Overview</TabsTab>
          <TabsTab value="pages">Pages · 4</TabsTab>
          <TabsTab value="history">History</TabsTab>
        </TabsList>
      </div>
      <TabsPanel value="overview">
        <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="grid min-w-0 gap-5">
            <NowShowing state={state} current={current} showing={showing} onShow={setShowing} phone={phone} />
            <Publication state={state} />
          </div>
          <div className="grid min-w-0 gap-5">
            <Screen state={state} />
            <Activity state={state} />
          </div>
        </div>
      </TabsPanel>
    </Tabs>
  </div>
}

function Section({ title, aside, children, className }: { title: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return <Card render={<section />} className={cn("gap-0 overflow-hidden py-0", className)}>
    <div className="flex min-h-12 items-center justify-between gap-3 border-b border-haku-divider-subtle px-4 py-2.5">
      <h2 className="text-[15px] font-medium">{title}</h2>{aside}
    </div>
    {children}
  </Card>
}

function NowShowing({ state, current, showing, onShow, phone }: { state: State; current: typeof pages[number]; showing: string; onShow: (id: string) => void; phone: boolean }) {
  const caption = state === "online" ? <>On screen now · since 6:12 PM</> : state === "offline" ? <>Last thing it showed · 2:02 PM</> : <>Preview of the Home page · not on a screen yet</>
  return <Section title={state === "unpaired" ? "Preview" : "Now showing"} aside={<span className="text-xs text-haku-tertiary">{caption}</span>}>
    <div className="grid gap-4 p-4">
      <div className="mx-auto w-full max-w-[640px] rounded-[22px] border border-haku-divider bg-black p-2.5 shadow-lg/10">
        <div className="relative overflow-hidden rounded-[14px]">
          <img src={img(current.image)} alt={`${current.name} page`} className={cn("block aspect-[1344/840] w-full object-cover", state === "offline" && "opacity-60 saturate-50")} />
          {state === "offline" && <span className="absolute top-3 left-3 rounded-full bg-black/70 px-2.5 py-1 text-xs text-white backdrop-blur">Last known</span>}
        </div>
      </div>
      <div className={cn("grid gap-3", phone ? "grid-cols-2" : "grid-cols-4")}>
        {pages.map(page => <button key={page.id} type="button" onClick={() => onShow(page.id)}
          className={cn("group grid gap-1.5 rounded-lg p-1.5 text-start outline-none focus-visible:ring-2 focus-visible:ring-ring", showing === page.id ? "bg-accent" : "hover:bg-accent/50")}>
          <img src={img(page.image)} alt="" className={cn("aspect-[1344/840] w-full rounded-md border object-cover", showing === page.id ? "border-cta" : "border-haku-divider")} />
          <span className="flex items-center gap-1.5 px-0.5 text-xs">
            {page.home && <StudioIcon icon={Home01Icon} className="size-3.5 text-haku-tertiary" />}
            <span className="truncate">{page.name}</span>
            {showing === page.id && state !== "unpaired" && <span className="ms-auto font-mono text-[10px] tracking-[0.08em] text-cta uppercase">{state === "offline" ? "Last shown" : "Showing"}</span>}
          </span>
        </button>)}
      </div>
    </div>
  </Section>
}

function Publication({ state }: { state: State }) {
  return <Section title="Publication">
    <div className="grid gap-0 sm:grid-cols-2">
      <div className="grid gap-1 border-b border-haku-divider-subtle px-4 py-3.5 sm:border-e sm:border-b-0">
        <span className={label}>On the screen</span>
        <span className="text-sm">{state === "unpaired" ? "Not published" : "r019 · 18 Dec, 5:50 PM"}</span>
        {state !== "unpaired" && <span className="text-xs text-haku-secondary">Published by Jimmy{state === "offline" ? " · not delivered yet" : " · delivered"}</span>}
      </div>
      <div className="flex items-center justify-between gap-3 px-4 py-3.5">
        <div className="grid gap-1">
          <span className={label}>Draft</span>
          <span className="text-sm">3 unpublished changes</span>
          <span className="text-xs text-haku-secondary">Edited 4 min ago · Weather, Clock</span>
        </div>
        <Button variant="outline" size="sm"><StudioIcon icon={CloudUploadIcon} />Review & publish</Button>
      </div>
    </div>
  </Section>
}

function Screen({ state }: { state: State }) {
  if (state === "unpaired") return <Section title="Screen">
    <div className="grid gap-4 p-4">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg border border-dashed border-haku-divider text-haku-tertiary"><StudioIcon icon={DisplayIcon} strokeWidth={1.5} /></span>
        <p className="m-0 text-sm text-haku-secondary">Open <span className="font-mono text-haku-primary">haku.home/display</span> on the screen, then enter the code it shows.</p>
      </div>
      <OTPField length={6} validationType="alphanumeric" className="font-mono" aria-label="Code on the screen">
        {[0, 1, 2].map(index => <OTPFieldInput key={index} className="font-mono uppercase" />)}
        <OTPFieldSeparator />
        {[3, 4, 5].map(index => <OTPFieldInput key={index} className="font-mono uppercase" />)}
      </OTPField>
      <Button variant="jade" disabled className="justify-self-start">Pair screen</Button>
      <p className="m-0 border-t border-haku-divider-subtle pt-3 text-xs text-haku-tertiary">A screen waiting to be added also shows up in notifications.</p>
    </div>
  </Section>
  return <Section title="Screen">
    <div className="grid gap-0">
      <div className="flex items-center gap-3 px-4 py-3.5">
        <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-lg border", state === "online" ? "border-haku-positive/40 bg-haku-positive/10 text-haku-positive" : "border-warning/40 bg-warning/10 text-warning")}>
          <StudioIcon icon={state === "online" ? DisplayIcon : WifiDisconnected01Icon} strokeWidth={1.5} />
        </span>
        <div className="grid min-w-0 gap-0.5">
          <span className="text-sm">Chromium 131 on Linux</span>
          <span className="truncate font-mono text-[11px] text-haku-tertiary">192.168.1.42 · paired 17 Dec 2026</span>
        </div>
      </div>
      {state === "offline" && <div className="px-4 pb-3"><Alert variant="warning">
        <StudioIcon icon={WifiDisconnected01Icon} />
        <AlertTitle>Offline for 4 hours</AlertTitle>
        <AlertDescription>It keeps showing its saved pages. Check its power and Wi-Fi.</AlertDescription>
      </Alert></div>}
      <dl className="m-0 border-t border-haku-divider-subtle">
        {[
          ["Screen", "1344 × 840 · landscape"],
          ["Appearance", "Auto · dark now"],
          ["Brightness", "80% · dims 11 PM–7 AM"],
          ["App version", state === "offline" ? "0.38.2 · update waiting" : "0.38.2"],
        ].map(([key, value]) => <div key={key} className="grid grid-cols-[7rem_minmax(0,1fr)] items-center gap-3 border-b border-haku-divider-subtle px-4 py-2.5 last:border-b-0">
          <dt className="text-xs text-haku-secondary">{key}</dt><dd className="m-0 text-[13px]">{value}</dd>
        </div>)}
      </dl>
      <div className="grid gap-2 border-t border-haku-divider-subtle px-4 py-3">
        <span className="text-xs text-haku-secondary">Kiosk address, the same for every screen</span>
        <div className="flex h-8 items-center justify-between rounded-md border border-haku-divider bg-haku-raised ps-2.5 pe-1 font-mono text-xs">
          https://haku.home/display<Button variant="ghost" size="icon-xs" aria-label="Copy"><StudioIcon icon={Copy01Icon} /></Button>
        </div>
      </div>
      <div className="flex flex-wrap gap-2 border-t border-haku-divider-subtle px-4 py-3">
        <Button variant="outline" size="sm"><StudioIcon icon={DisplayIcon} />Replace screen</Button>
        <Button variant="destructive-outline" size="sm"><StudioIcon icon={LinkOffIcon} />Unpair</Button>
        {state === "online" && <Button variant="outline" size="icon-sm" className="ms-auto" aria-label="Reload screen" title="Reload screen"><StudioIcon icon={RefreshIcon} /></Button>}
      </div>
    </div>
  </Section>
}

function Activity({ state }: { state: State }) {
  const items = state === "unpaired"
    ? [["Created in Home", "Today", "neutral"]]
    : [
        ...(state === "offline" ? [["Went offline", "2:02 PM", "warning"]] : [["Showing Clock (rotation)", "6:12 PM", "neutral"]]),
        ["Published r019", "5:50 PM", "positive"],
        ["Settings changed · brightness", "Yesterday", "neutral"],
        ["Paired from code K7Q·4MX", "17 Dec", "positive"],
      ]
  return <Section title="Activity" aside={<Button variant="ghost" size="xs" className="text-haku-secondary">See all<StudioIcon icon={ArrowRight02Icon} /></Button>}>
    <ul className="m-0 grid list-none gap-3 p-4 text-xs">
      {items.map(([text, time, tone]) => <li key={text} className="flex items-baseline gap-2.5">
        <span aria-hidden className={cn("size-1.5 shrink-0 self-center rounded-full", tone === "positive" ? "bg-haku-positive" : tone === "warning" ? "bg-warning" : "bg-haku-tertiary")} />
        <span className="min-w-0 flex-1 text-haku-secondary">{text}</span>
        <span className="shrink-0 font-mono text-haku-tertiary">{time}</span>
      </li>)}
    </ul>
  </Section>
}
