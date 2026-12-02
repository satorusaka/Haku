import type { Icon, IconProps } from "@phosphor-icons/react"

/** A Phosphor icon component, such as `HouseIcon`. */
export type StudioGlyph = Icon

type StudioIconProps = Omit<IconProps, "weight" | "mirrored"> & {
  icon: StudioGlyph
  /** Regular everywhere; Fill marks what is selected or active (the current nav item, the active tool). */
  weight?: "regular" | "fill"
}

/**
 * Studio's icons are Phosphor (MIT). Size them with a `size-*` class: 16 px in menus, tables and inputs, 20 px in the
 * sidebar and toolbars. Icons are decorative unless they carry a role or label.
 */
export function StudioIcon({ icon: Glyph, weight = "regular", size = 24, "aria-hidden": hidden, ...props }: StudioIconProps) {
  const decorative = !props.role && !props["aria-label"] && !props["aria-labelledby"]
  return <Glyph weight={weight} size={size} aria-hidden={hidden ?? (decorative ? true : undefined)} {...props} />
}
