import type { V1AppearanceSchedule, V1Configuration, V1DisplaySettings } from '@haku/contracts'
import type { DisplayStyle } from '@haku/renderer-react'
// How a display looks right now (ADR-027, ADR-030): light or dark from the mode and the server's sunrise and sunset
// schedule, the page's surface and rendering overrides, and night dimming. Pure functions, so they're testable in Node.

type Page = V1Configuration['pages'][number]

/** The local date (YYYY-MM-DD) and minutes past midnight of an instant in a time zone. */
export function localClock(now: Date, timeZone: string) {
  let parts: Intl.DateTimeFormatPart[]
  try {
    parts = new Intl.DateTimeFormat('en-CA', {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(now)
  } catch {
    return localClock(now, 'UTC')
  }
  const part = (type: string) => parts.find(item => item.type === type)?.value ?? '00'
  return { date: `${part('year')}-${part('month')}-${part('day')}`, minutes: Number(part('hour')) * 60 + Number(part('minute')) }
}

const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))

/**
 * Whether it's night: between today's dark and light times. The server sends a week of days; past it, or before the
 * first fetch, the display falls back to the custom times in the household time zone.
 */
export function isNight(schedule: V1AppearanceSchedule | undefined, appearance: V1DisplaySettings['appearance'], now: Date) {
  const timeZone = schedule?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone
  const clock = localClock(now, timeZone)
  const day = schedule?.days.find(item => item.date === clock.date)
  if (day) {
    if (day.allDay) return day.allDay === 'dark'
    const time = now.getTime()
    const light = day.lightAt ? Date.parse(day.lightAt) : null
    const dark = day.darkAt ? Date.parse(day.darkAt) : null
    if (light !== null && dark !== null) return light <= dark ? time < light || time >= dark : time >= dark && time < light
    if (light !== null) return time < light
    if (dark !== null) return time >= dark
  }
  const light = minutesOf(appearance.lightAt)
  const dark = minutesOf(appearance.darkAt)
  return light <= dark ? clock.minutes < light || clock.minutes >= dark : clock.minutes >= dark && clock.minutes < light
}

/**
 * The next instant after `now` when it may turn light or dark: the schedule's next sunrise or sunset, or the next custom
 * light or dark time in the household time zone past the schedule. The display wakes at that instant, so the theme and
 * night dimming change on time rather than up to a minute late.
 */
export function nextChange(schedule: V1AppearanceSchedule | undefined, appearance: V1DisplaySettings['appearance'], now: Date) {
  const time = now.getTime()
  const instants = (schedule?.days ?? []).flatMap(day => [day.lightAt, day.darkAt])
    .filter((value): value is string => value !== null).map(value => Date.parse(value)).filter(value => value > time)
  if (instants.length) return new Date(Math.min(...instants))
  // Past the schedule: the next custom time, found a minute at a time over the next day.
  const night = isNight(schedule, appearance, now)
  const start = Math.floor(time / 60_000) * 60_000
  for (let at = start + 60_000; at <= start + 86_400_000; at += 60_000) {
    if (isNight(schedule, appearance, new Date(at)) !== night) return new Date(at)
  }
  return null
}

/** The display style for a page. The grid sets the cell pitch. Reduced motion turns Low power on too (HAK-127). */
export function displayStyle(settings: V1DisplaySettings, night: boolean, page: Page | undefined, reducedMotion = false): Omit<DisplayStyle, 'cellPitch'> {
  const mode = settings.appearance.mode
  return {
    appearance: mode === 'automatic' ? (night ? 'dark' : 'light') : mode,
    surface: page?.appearance?.surface ?? settings.surface,
    rendering: page?.appearance?.rendering ?? settings.rendering,
    keyColor: settings.keyColor,
    cornerScale: settings.cornerScale,
    lowPower: settings.lowPower || reducedMotion,
  }
}

/** Brightness after night dimming: never brighter than the dimming level at night. */
export function screenBrightness(settings: V1DisplaySettings, night: boolean) {
  const dimmed = night && settings.nightDimming.enabled && settings.nightDimming.level < settings.brightness
  return { brightness: dimmed ? settings.nightDimming.level : settings.brightness, dimmed }
}

/** The background a page shows: its own, or the display's from its settings. */
export function pageBackground(settings: Pick<V1DisplaySettings, 'background'>, page: Page | undefined) {
  return page?.background ?? settings.background ?? null
}
