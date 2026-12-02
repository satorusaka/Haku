import { chromeIcons, type ChromeIconName, type IconWeight } from './icons.ts'

/**
 * A Haku icon by name outside a widget: Studio's icon picker, or the Display Runtime's toolbar. It carries no display styles: size it with
 * `className` and it draws in currentColor. Decorative unless given a label.
 */
export function HakuIcon({ name, weight = 'regular', label, className }: { name: ChromeIconName; weight?: IconWeight; label?: string; className?: string }) {
  return <svg className={className} viewBox="0 0 256 256" fill="currentColor" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
    {chromeIcons[name][weight].map((d, index) => <path key={index} d={d} />)}
  </svg>
}
