import { HugeiconsIcon, type HugeiconsIconProps } from "@hugeicons/react"

type StudioIconProps = Omit<HugeiconsIconProps, "altIcon" | "showAlt">

export function StudioIcon({ "aria-hidden": hidden, ...props }: StudioIconProps) {
  const decorative = !props.role && !props["aria-label"] && !props["aria-labelledby"]
  return <HugeiconsIcon aria-hidden={hidden ?? (decorative ? true : undefined)} {...props} />
}
