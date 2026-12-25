import { createElement, type ComponentProps } from 'react'
import {
  ArrowDown01Icon, ArrowUp01Icon, LoaderCircleIcon, Tick02Icon, UnfoldMoreIcon,
} from '@hugeicons/core-free-icons'

// The display's own shell draws Hugeicons Free in Stroke Rounded, like Studio (ADR-037, amended 6 December 2026).
// Widgets and anything on the panel's pages keep Material Symbols through HakuIcon. The icon data is imported per
// icon and drawn as inline paths, with no icon runtime package.

type IconData = readonly (readonly [string, { readonly [key: string]: string | number }])[]
export type ShellGlyph = IconData

export function ShellIcon({ icon, size = 24, ...props }: Omit<ComponentProps<'svg'>, 'children'> & { icon: ShellGlyph; size?: number }) {
  const decorative = !props.role && !props['aria-label']
  return <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width={size} height={size} fill="none"
    aria-hidden={decorative ? true : undefined} {...props}>
    {/* The icon data already uses React's attribute names (strokeWidth, strokeLinecap). */}
    {icon.map(([tag, { key: _key, ...attrs }], index) => createElement(tag, { ...attrs, key: index }))}
  </svg>
}

function glyph(icon: ShellGlyph) {
  return function DisplayIcon(props: Omit<ComponentProps<typeof ShellIcon>, 'icon'>) {
    return <ShellIcon icon={icon} {...props} />
  }
}

export const ChevronDownIcon = glyph(ArrowDown01Icon)
export const ChevronUpIcon = glyph(ArrowUp01Icon)
export const ChevronsUpDownIcon = glyph(UnfoldMoreIcon)
export const CheckIcon = glyph(Tick02Icon)
export const SpinnerIcon = glyph(LoaderCircleIcon)
