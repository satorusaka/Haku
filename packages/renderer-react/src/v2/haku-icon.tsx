import type { ComponentProps } from 'react'
import { iconData, type IconWeight } from './icons.ts'

export function NamedIconSvg({ paths, label, viewBox = '0 0 24 24', ...props }: ComponentProps<'svg'> & { paths: readonly string[]; label?: string }) {
  return <svg viewBox={viewBox} fill="currentColor" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} {...props}>
    {paths.map((d, index) => <path key={index} d={d} />)}
  </svg>
}

/**
 * A Material Symbol outside a widget, for the Display Runtime's chrome or Studio's icon picker. A name with no drawing
 * yet (Studio's catalog still loading) keeps its box empty.
 */
export function HakuIcon({ name, weight = 'regular', label, ...props }: Omit<ComponentProps<'svg'>, 'name'> & { name: string; weight?: IconWeight; label?: string }) {
  return <NamedIconSvg paths={iconData(name)?.[weight] ?? []} label={label} {...props} />
}
