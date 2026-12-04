import { HugeiconsIcon, type HugeiconsIconProps, type IconSvgElement } from "@hugeicons/react"

export type StudioGlyph = IconSvgElement

type StudioIconProps = Omit<HugeiconsIconProps, "altIcon" | "showAlt">

export function StudioIcon({ "aria-hidden": hidden, ...props }: StudioIconProps) {
  const decorative = !props.role && !props["aria-label"] && !props["aria-labelledby"]
  return <HugeiconsIcon aria-hidden={hidden ?? (decorative ? true : undefined)} {...props} />
}
