import { useState } from 'react'
import { HugeiconsIcon } from '@hugeicons/react'
import { Sun03Icon } from '@hugeicons/core-free-icons'
import { Button } from '@studio/components/ui/button'
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from '@studio/components/ui/dialog'
import { readTheme, saveTheme } from './theme.ts'
import { KitControls } from './kit-controls.tsx'
import { KitComposites } from './kit-composites.tsx'
import { Toaster } from '@studio/components/ui/sonner'
import { TooltipProvider } from '@studio/components/ui/tooltip'

const surfaces = [
  ['Canvas', 'bg-surface-canvas'],
  ['Sidebar', 'bg-surface-sidebar'],
  ['Panel', 'bg-surface-panel'],
  ['Raised', 'bg-surface-raised'],
  ['Overlay', 'bg-surface-overlay'],
  ['Inset', 'bg-surface-inset'],
]

export function Kit() {
  const [theme, setTheme] = useState(readTheme)

  function toggleTheme() {
    const next = theme === 'dark' ? 'light' : 'dark'
    saveTheme(next)
    setTheme(next)
  }

  return (
    <TooltipProvider>
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-10 sm:py-12">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border-default pb-5">
        <h1 className="text-studio-display">Studio kit</h1>
        <Button variant="secondary" onClick={toggleTheme}>
          <HugeiconsIcon icon={Sun03Icon} size={16} aria-hidden="true" />
          {theme === 'dark' ? 'Use light theme' : 'Use dark theme'}
        </Button>
      </header>

      <section aria-labelledby="surfaces" className="border-b border-border-default py-8">
        <h2 id="surfaces" className="mb-4 text-studio-heading">Surfaces</h2>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {surfaces.map(([label, background]) => (
            <li key={label} className={`flex h-20 items-end rounded-panel border border-border-default p-3 ${background}`}>
              {label}
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="type" className="space-y-3 border-b border-border-default py-8">
        <h2 id="type" className="text-studio-heading">Typography</h2>
        <p className="text-studio-title">Display detail</p>
        <p className="text-studio-body">Screens you pair with Haku.</p>
        <p className="text-studio-body-strong">Each display belongs to one Space.</p>
        <p className="font-mono text-studio-code text-text-secondary">/display/desk-clock</p>
      </section>

      <section aria-labelledby="controls" className="py-8">
        <h2 id="controls" className="mb-4 text-studio-heading">Controls</h2>
        <div className="mb-6 flex flex-wrap items-center gap-3">
          <Dialog>
            <DialogTrigger render={<Button />}>Open dialog</DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Studio theme</DialogTitle>
                <DialogDescription>Dialogs use the selected Studio theme.</DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <DialogClose render={<Button variant="secondary" />}>Close dialog</DialogClose>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
        <KitControls />
      </section>
      <KitComposites />
      <Toaster theme={theme} />
    </main>
    </TooltipProvider>
  )
}
