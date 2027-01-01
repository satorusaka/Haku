import type { CSSProperties } from 'react'
import { HakuIcon } from '../display/haku-icon.tsx'
import { environment, type WidgetEnvironment } from './model.ts'

/** How much of the placeholder a size has room for: the icon alone, a row, or the icon over the words. */
function arrangement(footprint: string) {
  if (footprint === 'page') return 'page'
  const [cols = 1, rows = 1] = footprint.split('x').map(Number)
  return cols === 1 ? 'icon' : rows === 1 ? 'row' : 'stack'
}

/**
 * What a tile says in place of a widget that can't be drawn: which widget it is, then what is wrong. One column has
 * room for the icon only, and the words are spoken.
 */
export function CannotShow({ title, footprint, children = 'Can’t be shown', renderFailed }: { title: string; footprint: string; children?: string; renderFailed?: boolean }) {
  return <div className="hw-cannot-show" data-arrangement={arrangement(footprint)} data-render-failed={renderFailed || undefined} role="status">
    <HakuIcon name="extension_off" className="hw-cannot-show-icon" />
    <div className="hw-cannot-show-words"><b>{title}</b><span>{children}</span></div>
  </div>
}

/**
 * A whole tile for a widget the host can't draw, on the same surface as the widgets around it. A Full Page has no tile
 * surface, so there the words sit on the page's wallpaper in its tone, as a bare widget's do.
 */
export function CannotShowTile({ title, footprint, env: supplied, children }: { title: string; footprint: string; env?: Partial<WidgetEnvironment>; children?: string }) {
  const env = environment(footprint, supplied)
  const page = footprint === 'page'
  return <article className="hw" aria-label={title} data-fallback="true" data-footprint={footprint} data-bare={page || undefined}
    data-shaded={(page && env.backdrop === 'shaded') || undefined}
    data-theme={!page ? env.theme : env.backdrop === 'shaded' ? 'dark' : env.backdrop ?? env.theme} data-surface={env.surface ?? 'solid'} data-tinted={env.tinted} data-quiet={env.lowPower || env.reducedMotion}
    data-font={env.font} dir={env.direction} lang={env.locale}
    style={{ width: env.width, height: env.height, '--hw-unit': env.zoom / 100 + 'px', '--hw-corner-scale': env.cornerScale ?? 1, '--hw-color': env.keyColor } as CSSProperties}>
    <CannotShow title={title} footprint={footprint}>{children}</CannotShow>
  </article>
}
