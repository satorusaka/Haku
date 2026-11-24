import { cn } from "@/lib/utils"

/**
 * The four-dot Haku mark from Sketch (Brand / Logo placeholder), used for this preview (D6).
 * Drawn from tokens so it follows the theme.
 */
export function HakuMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={cn("size-6 shrink-0", className)} aria-hidden="true" focusable="false">
      <rect width="24" height="24" rx="6" className="fill-text-primary" />
      {[
        [9, 9.5],
        [15, 9.5],
        [9, 14.5],
        [15, 14.5],
      ].map(([cx, cy]) => (
        <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="1.9" className="fill-surface-canvas" />
      ))}
    </svg>
  )
}

export function HakuLogo({ className, label = "Haku" }: { className?: string; label?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5 text-studio-subheading text-text-primary", className)}>
      <HakuMark />
      <span>{label}</span>
    </span>
  )
}
