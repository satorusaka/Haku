import { useState } from "react"
import { useSearchParams } from "react-router"
import { Tv02Icon as DisplayIcon, PuzzleIcon, WifiDisconnected01Icon, CheckmarkCircle02Icon, ServerStack01Icon } from "@hugeicons/core-free-icons"
import { AddDisplayDialog, type WaitingDevice } from "@/features/notifications/add-display-dialog"
import { NotificationTray, type TrayItem } from "@/features/notifications/notification-tray"
import { AppShell } from "@/shell/app-shell"
import { navGroups } from "@/shell/nav"
import { useMediaQuery } from "@/shell/use-media-query"
import { sampleDisplays } from "./displays-fixture-data"
import { DisplaysPreview, type DisplaysView } from "./displays-preview"
import { allSpaces } from "./displays-toolbar"

// Mock for device-first pairing and the notification tray (not wired to the server).
// /__pairing?tray opens the tray; &offline adds the server-offline row; &empty shows no notifications;
// &dialog=new|existing|enter|wrong opens Add display.
const device: WaitingDevice = { code: "K7Q4MX", size: "1280 × 800", orientation: "Landscape", browser: "Chromium 131 · Linux", address: "192.168.1.42", asked: "2 min ago" }

export default function PairingFixture() {
  const [query] = useSearchParams()
  const phone = useMediaQuery("(width < 768px)")
  const [trayOpen, setTrayOpen] = useState(query.has("tray"))
  const dialogParam = query.get("dialog")
  const [dialog, setDialog] = useState(dialogParam !== null)
  const [view, setView] = useState<DisplaysView>({ space: allSpaces, search: "", sort: "none" })
  const groups = navGroups.map(group => ({ ...group, items: group.items.map(item => ({ ...item, to: "/__pairing" })) }))
  const review = () => { setTrayOpen(false); setDialog(true) }
  const items: TrayItem[] = query.has("empty") ? [] : [
    ...(query.has("offline") ? [{ id: "server", icon: ServerStack01Icon, tone: "danger" as const, pinned: true, title: "Server offline",
      detail: "Studio can't reach Haku. Changes wait until it's back. Retrying…", time: "Now" }] : []),
    { id: "pair", icon: DisplayIcon, tone: "attention", unread: true, title: "A new screen wants to be added",
      detail: <>Code <span className="font-mono text-haku-primary">K7Q·4MX</span> · 1280 × 800 landscape · Chromium on Linux</>,
      time: "2m", action: { label: "Review", onClick: review } },
    { id: "ext", icon: PuzzleIcon, title: "SG Bus Arrivals 2.3.0 installed", detail: "Updated automatically from 2.2.1.", time: "1h", unread: true },
    { id: "offline", icon: WifiDisconnected01Icon, title: "Hallway clock went offline", detail: "Last seen 14:02. It keeps showing its saved pages.", time: "3h" },
    { id: "paired", icon: CheckmarkCircle02Icon, title: "Kitchen panel paired", detail: "Approved by you from code 9RT·2HC.", time: "Tue" },
  ]
  return <AppShell groups={groups} role="owner" preview active="displays" title="Displays" workspace="Home lab"
    counts={{ displays: sampleDisplays.length }} account="KA"
    tray={<NotificationTray items={items} open={trayOpen} onOpenChange={setTrayOpen} />}>
    <DisplaysPreview isOwner displays={sampleDisplays} createDisplay={() => sampleDisplays[0]!} view={view} onViewChange={setView} detailPath={() => "/__pairing"} />
    <AddDisplayDialog phone={phone} open={dialog} onOpenChange={setDialog} device={device}
      initialCode={dialogParam === "enter" ? "" : dialogParam === "wrong" ? "K7Q4NX" : device.code}
      initialTarget={dialogParam === "existing" ? "existing" : "new"} wrongCode={dialogParam === "wrong"}
      existing={sampleDisplays.map(display => ({ id: display.id, name: display.name, space: display.space, paired: display.paired }))}
      spaces={["Home", "Kitchen", "Studio flat"]} />
  </AppShell>
}
