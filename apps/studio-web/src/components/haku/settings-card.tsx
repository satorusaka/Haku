import type { ReactNode } from "react"
import { StudioIcon, type StudioGlyph } from "@/components/haku/icon"
import { cn } from "@/lib/utils"

// Grouped settings cards (ADR-030): a mono section label over one card of rows. A top-level row leads with an icon;
// a follow-on row (a setting that only applies because of the row above) is indented to the label, without an icon.

export function SettingsSection({ title, caption, children }: { title: string; caption?: string; children: ReactNode }) {
  return <section aria-label={title} className="grid gap-2">
    <div className="flex items-baseline justify-between gap-3 px-0.5">
      <h3 className="font-mono text-xs tracking-[0.1em] text-haku-tertiary uppercase">{title}</h3>
      {caption && <p className="font-mono text-xs text-haku-tertiary">{caption}</p>}
    </div>
    <div className="divide-y divide-haku-divider-subtle rounded-xl border border-haku-divider-subtle bg-muted">{children}</div>
  </section>
}

export function SettingsRow({ icon, label, note, children, className }: {
  icon: StudioGlyph
  label: ReactNode
  note?: ReactNode
  children?: ReactNode
  className?: string
}) {
  return <div className={cn("flex min-h-11 items-center gap-3 px-3.5 py-2", className)}>
    <StudioIcon icon={icon} size={18} strokeWidth={1.5} className="shrink-0 text-haku-secondary" />
    <div className="me-auto min-w-0">
      <p>{label}</p>
      {note && <p className="mt-0.5 text-xs text-haku-secondary">{note}</p>}
    </div>
    {children !== undefined && <div className="flex shrink-0 items-center">{children}</div>}
  </div>
}

/** A follow-on row: indented to line up with the labels above, in secondary text. */
export function SettingsSubRow({ label, children, className }: { label?: ReactNode; children?: ReactNode; className?: string }) {
  return <div className={cn("flex min-h-10 items-center gap-3 py-1.5 ps-11 pe-3.5", className)}>
    {label !== undefined && <p className="me-auto min-w-0 text-haku-secondary">{label}</p>}
    {children}
  </div>
}

/** Free-form content inside a card, such as a grid of pictures. */
export function SettingsBlock({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("px-3.5 py-3", className)}>{children}</div>
}
