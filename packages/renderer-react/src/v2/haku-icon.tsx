import type { ComponentProps } from 'react'
import { chromeIcons, type ChromeIconName, type IconWeight } from './icons.ts'

export function NamedIconSvg({ paths, label, viewBox = '0 0 24 24', ...props }: ComponentProps<'svg'> & { paths: readonly string[]; label?: string }) {
  return <svg viewBox={viewBox} fill="currentColor" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} {...props}>
    {paths.map((d, index) => <path key={index} d={d} />)}
  </svg>
}

/** A Haku icon outside a widget, for the Display Runtime's chrome or a Studio preview of Display artwork. */
export function HakuIcon({ name, weight = 'regular', label, ...props }: Omit<ComponentProps<'svg'>, 'name'> & { name: ChromeIconName; weight?: IconWeight; label?: string }) {
  return <NamedIconSvg paths={chromeIcons[name][weight]} label={label} {...props} />
}
