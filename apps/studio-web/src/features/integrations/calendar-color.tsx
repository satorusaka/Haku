// A calendar's colour (HAK-371; Jimmy, 17 December 2026: "Once per calendar, in Studio"). Each calendar resource has one
// colour from the calendar palette, and every widget paints the calendar in it. The Owner sets it on the calendar in
// the integration's Resources, or from a calendar chip in the widget inspector: both change the same colour.
import type { CSSProperties } from "react"
import { calendarColors, type CalendarColor } from "@haku/contracts/widgets"
import { toneDark, toneLight } from "@haku/renderer-react/widgets"
import { Button } from "@/components/ui/button"
import { Menu, MenuGroup, MenuGroupLabel, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuSeparator, MenuTrigger } from "@/components/ui/menu"
import { cn } from "@/lib/utils"

export const calendarColorNames: Record<CalendarColor, string> = {
  amber: "Amber", blue: "Blue", red: "Red", green: "Green", purple: "Purple", teal: "Teal", pink: "Pink", grey: "Grey",
}

/** What Studio knows of a calendar's colour, from the resource lists. */
export type CalendarColorState = { color: CalendarColor; automaticColor?: CalendarColor; colorChosen?: boolean }

/** A dot in the calendar's colour as displays draw it, in Studio's light or dark appearance. */
export function CalendarSwatch({ color, className }: { color: CalendarColor; className?: string }) {
  const slot = calendarColors.indexOf(color)
  return <span aria-hidden data-calendar-color={color}
    style={{ "--swatch-light": toneLight[slot], "--swatch-dark": toneDark[slot] } as CSSProperties}
    className={cn("inline-block size-3 shrink-0 rounded-full bg-(--swatch-light) dark:bg-(--swatch-dark)", className)} />
}

/**
 * The colour picker for one calendar: a swatch button that opens the palette, with Automatic first (the provider's
 * colour, or the one Haku gave the calendar). `onChange(null)` leaves it automatic.
 */
export function CalendarColorMenu({ label, heading, state, disabled, size = "icon-sm", className, onChange }: {
  label: string
  /** The palette's heading: "Family in every widget" unless given, such as "In this widget" for one widget's entry. */
  heading?: string
  state: CalendarColorState
  disabled?: boolean
  size?: "icon-sm" | "icon-xs"
  className?: string
  onChange: (color: CalendarColor | null) => void
}) {
  const automatic = state.automaticColor ?? state.color
  const value = state.colorChosen ? state.color : "automatic"
  // Inside a combobox chip the button must not reach the chip, which would open the picker or remove the calendar.
  const keep = { onPointerDown: (event: { stopPropagation(): void }) => event.stopPropagation(),
    onKeyDown: (event: { key: string; stopPropagation(): void }) => { if (event.key !== "Tab") event.stopPropagation() } }
  return <Menu>
    <MenuTrigger disabled={disabled} {...keep} render={<Button variant="ghost" size={size} className={className}
      aria-label={`Colour of ${label}: ${calendarColorNames[state.color]}`} title={`${calendarColorNames[state.color]}. Change the colour`} />}>
      <CalendarSwatch color={state.color} />
    </MenuTrigger>
    <MenuPopup align="start" {...keep}>
      <MenuGroup>
        <MenuGroupLabel>{heading ?? `${label} in every widget`}</MenuGroupLabel>
        <MenuRadioGroup value={value} onValueChange={next => onChange(next === "automatic" ? null : next as CalendarColor)}>
          <MenuRadioItem value="automatic" closeOnClick>
            <span className="flex items-center gap-2"><CalendarSwatch color={automatic} />Automatic
              <span className="text-haku-secondary">{calendarColorNames[automatic]}</span></span>
          </MenuRadioItem>
          <MenuSeparator />
          {calendarColors.map(color => <MenuRadioItem key={color} value={color} closeOnClick>
            <span className="flex items-center gap-2"><CalendarSwatch color={color} />{calendarColorNames[color]}</span>
          </MenuRadioItem>)}
        </MenuRadioGroup>
      </MenuGroup>
    </MenuPopup>
  </Menu>
}
