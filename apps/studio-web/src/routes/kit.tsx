import { ArrowDown01Icon as ChevronDownIcon, Cursor01Icon, Move01Icon } from "@hugeicons/core-free-icons"
import { StudioIcon } from "@/components/haku/icon"
import { useState } from "react"
import { useSearchParams } from "react-router"

import { Button } from "@/components/ui/button"
import { Dialog, DialogClose, DialogDescription, DialogFooter, DialogHeader, DialogPopup, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Menu, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "@/components/ui/menu"
import { Toolbar, ToolbarButton } from "@/components/ui/toolbar"
import { ToastProvider, toastManager } from "@/components/ui/toast"
import { LabelBadge, StatusBadge } from "@/shell/status-badge"
import { useTheme } from "@/theme/theme"

function ThemeMenu() {
  const { theme, setTheme } = useTheme()
  return (
    <Menu>
      <MenuTrigger render={<Button variant="outline" />}>
        Appearance<StudioIcon icon={ChevronDownIcon} />
      </MenuTrigger>
      <MenuPopup align="end" aria-label="Appearance">
        <MenuRadioGroup value={theme} onValueChange={setTheme}>
          <MenuRadioItem value="dark">Dark</MenuRadioItem>
          <MenuRadioItem value="light">Light</MenuRadioItem>
        </MenuRadioGroup>
      </MenuPopup>
    </Menu>
  )
}

/** Every badge, and the same ones in columns too narrow for them. */
function Badges() {
  return <section aria-label="Badges" className="mt-4 grid justify-items-start gap-3 bg-haku-canvas p-4">
    <div className="flex flex-wrap gap-2">
      <StatusBadge tone="positive">Connected</StatusBadge>
      <StatusBadge tone="warning" detail="since 14:05">Offline</StatusBadge>
      <StatusBadge tone="danger">Invalid credentials</StatusBadge>
      <StatusBadge tone="info">Test build</StatusBadge>
      <StatusBadge>Disabled</StatusBadge>
      <StatusBadge busy>Connecting</StatusBadge>
      <StatusBadge tone="positive" size="lg" detail="seen 12s ago">Online</StatusBadge>
      <LabelBadge>Built-in</LabelBadge>
    </div>
    {[190, 130, 64].map(width => <div key={width} data-testid={`narrow-${width}`} style={{ width }} className="flex border-e border-dashed">
      <StatusBadge tone="warning" detail="since 14:05">Offline</StatusBadge>
    </div>)}
  </section>
}

export default function Kit() {
  const [params] = useSearchParams()
  const [tool, setTool] = useState("Select")
  function resetSample() {
    toastManager.add({ title: "Sample reset" })
  }

  return (
    <ToastProvider>
      <div className="flex min-h-dvh flex-col p-2 pt-0 sm:p-3 sm:pt-0">
        <header className="flex h-14 items-center justify-between px-3 sm:px-5">
          <div className="flex items-center gap-3">
            <strong>Haku</strong><span aria-hidden className="h-4 border-s" />
            <span className="text-sm text-muted-foreground">Studio</span>
          </div>
          <ThemeMenu />
        </header>
        <main className="flex-1 rounded-xl border bg-background px-5 py-8 sm:p-10">
          <div className="mx-auto max-w-4xl">
            <h1 className="text-2xl font-semibold tracking-tight">Foundation gallery</h1>
            <p className="mt-2 text-sm text-muted-foreground">Studio controls and a live widget from the Display fixture.</p>
            {params.has("iconReview") && <Toolbar aria-label="Canvas tool examples" className="mt-4 flex gap-1">
              {([{ label: "Select", icon: Cursor01Icon }, { label: "Pan", icon: Move01Icon }]).map(({ label, icon }) =>
                <ToolbarButton key={label} aria-pressed={tool === label} onClick={() => setTool(label)}
                  render={<Button variant={tool === label ? "secondary" : "ghost"} size="sm" className="aria-pressed:text-active-tool" />}>
                  <StudioIcon icon={icon} />{label}
                </ToolbarButton>)}
            </Toolbar>}
            {params.has("badges") && <Badges />}
            <div className="mt-8 grid gap-5">
              <section className="rounded-xl border bg-card text-card-foreground">
                <h2 className="border-b px-5 py-4 font-semibold">Actions and feedback</h2>
                <div className="space-y-5 p-5">
                  <div>
                    <h3 className="mb-2 text-sm text-muted-foreground">Primary action</h3>
                    <Dialog>
                      <DialogTrigger render={<Button variant="jade" />}>Reset sample</DialogTrigger>
                      <DialogPopup className="sm:max-w-sm">
                        <DialogHeader>
                          <DialogTitle>Reset the sample?</DialogTitle>
                          <DialogDescription>This shows a toast, so the dialog and toast can be checked together.</DialogDescription>
                        </DialogHeader>
                        <DialogFooter>
                          <DialogClose render={<Button variant="ghost" />}>Cancel</DialogClose>
                          <DialogClose render={<Button variant="jade" />} onClick={resetSample}>Reset</DialogClose>
                        </DialogFooter>
                      </DialogPopup>
                    </Dialog>
                  </div>
                  <div>
                    <h3 className="mb-2 text-sm text-muted-foreground">Generic controls</h3>
                    <div className="flex flex-wrap gap-2">
                      <Button onClick={() => toastManager.add({ title: "Test notification" })}>Show toast</Button>
                      <Button variant="outline" disabled>Disabled</Button>
                      <Button variant="outline" loading>Loading</Button>
                    </div>
                  </div>
                </div>
              </section>
            </div>
          </div>
        </main>
      </div>
    </ToastProvider>
  )
}
