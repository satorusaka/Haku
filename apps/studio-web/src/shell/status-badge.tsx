import { useEffect, useRef, useState, type ReactNode } from "react"
import { Tooltip, TooltipPopup, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

type Tone = "neutral" | "positive" | "warning" | "danger" | "info"

const frame = "inline-flex max-w-full shrink-0 items-center overflow-hidden whitespace-nowrap border align-middle font-mono font-normal"
const small = "h-5 gap-1.5 rounded-[5px] px-[5px] text-[11px] leading-[14px]"
const label = "max-w-full truncate tracking-[0.06em] uppercase"

// Small text on a tint needs 4.5:1, so light theme deepens the green and amber inks.
const tones: Record<Tone, { box: string; bar: string }> = {
  neutral: { box: "border-haku-divider bg-haku-raised text-haku-secondary", bar: "bg-haku-tertiary" },
  positive: {
    box: "border-haku-positive/24 bg-haku-positive/13 text-[color-mix(in_srgb,var(--haku-studio-positive)_82%,black)] dark:text-haku-positive",
    bar: "bg-haku-positive",
  },
  warning: {
    box: "border-warning/24 bg-warning/13 text-[color-mix(in_srgb,var(--warning-foreground)_85%,black)] dark:text-warning-foreground",
    bar: "bg-warning",
  },
  danger: { box: "border-destructive/24 bg-destructive/13 text-destructive-foreground", bar: "bg-destructive" },
  info: { box: "border-info/24 bg-info/13 text-info-foreground", bar: "bg-info" },
}

/**
 * A state, in its colour. When space runs out the detail goes first, whole, because half a time misleads; then the
 * label shortens. A tooltip gives the full text of a shortened badge.
 */
export function StatusBadge({ children, detail, tone = "neutral", busy, size = "default", trailing, role }: {
  children: ReactNode
  /** Extra words after the state, such as "since 14:05". */
  detail?: string
  tone?: Tone
  /** Still being worked out: the bar moves. */
  busy?: boolean
  size?: "default" | "lg"
  /** An icon after the text, such as the arrow of a badge that can be pressed. */
  trailing?: ReactNode
  role?: "status"
}) {
  const text = useRef<HTMLSpanElement>(null)
  const [shortened, setShortened] = useState(false)
  useEffect(() => {
    const line = text.current
    const badge = line?.parentElement
    const state = line?.firstElementChild
    if (!line || !badge?.parentElement || !state) return
    const measure = () => {
      // The detail wraps onto a clipped second line when it doesn't fit, which leaves it readable to screen readers.
      // The badge then closes up around the label.
      line.style.width = ""
      const more = state.nextElementSibling
      const dropped = more instanceof HTMLElement && state instanceof HTMLElement && more.offsetTop >= state.offsetTop + state.offsetHeight
      if (dropped) line.style.width = `${Math.ceil(state.getBoundingClientRect().width)}px`
      setShortened(dropped || state.scrollWidth > state.clientWidth)
    }
    const observer = new ResizeObserver(measure)
    observer.observe(badge.parentElement)
    observer.observe(state)
    return () => observer.disconnect()
  }, [children, detail, shortened])

  const className = cn(frame, tones[tone].box, size === "lg" ? "h-6 gap-[7px] rounded-md px-[7px] text-xs leading-4" : small)
  const content = <>
    <span aria-hidden className={cn("relative w-0.5 shrink-0 overflow-hidden rounded-full", size === "lg" ? "h-3" : "h-2.5", busy ? "bg-haku-divider" : tones[tone].bar)}>
      {busy && <span className="absolute inset-x-0 top-0 h-2/5 animate-badge-busy rounded-full bg-haku-primary motion-reduce:top-[30%] motion-reduce:animate-none" />}
    </span>
    <span ref={text} className={cn("flex min-w-0 flex-wrap gap-x-[7px] overflow-hidden", size === "lg" ? "h-4" : "h-3.5")}>
      <span className={label}>{children}{detail && " "}</span>
      {detail && <span className="shrink-0 text-haku-secondary">{detail}</span>}
    </span>
    {trailing}
  </>
  if (!shortened) return <span role={role} data-slot="status-badge" className={className}>{content}</span>
  return <Tooltip>
    <TooltipTrigger render={<span role={role} data-slot="status-badge" className={className} />}>{content}</TooltipTrigger>
    <TooltipPopup role="tooltip">{children}{detail && ` ${detail}`}</TooltipPopup>
  </Tooltip>
}

/** What something is, such as Built-in or Home. It isn't a state, so it has no bar and no colour. */
export function LabelBadge({ children }: { children: ReactNode }) {
  return <span data-slot="label-badge" className={cn(frame, small, "border-haku-divider text-haku-secondary")}>
    <span className={label}>{children}</span>
  </span>
}
