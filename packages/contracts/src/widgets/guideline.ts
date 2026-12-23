import type { WidgetDiagnostic, WidgetManifest } from './types.ts'

/** Named tile insets in reference px (doc 24). Capsules add 2. */
export const namedInsets = { tight: 8, regular: 14, loose: 20 } as const
/** The default type ramp (ADR-032, doc 24): size → role. */
export const typeRamp: readonly (readonly [number, string])[] = [
  [10, 'dense caption'], [11, 'caption'], [13, 'body'], [14, 'name'], [16, 'large name'], [24, 'value S'], [32, 'value M'], [40, 'value L'],
]

function hint(code: string, path: string, footprint: string, expected: string, actual: string, text: string): WidgetDiagnostic {
  return { phase: 'presentation', severity: 'warning', code, path, footprint, expected, actual, hint: text }
}
const nearest = <T extends readonly [number, string]>(size: number, options: readonly T[]) =>
  options.reduce((best, option) => Math.abs(option[0] - size) < Math.abs(best[0] - size) ? option : best)

/**
 * Hints for the spacing and type guideline. They are warnings only: an off-guideline widget still validates and publishes.
 * CLI, Studio and the development server all use this one function, so the codes match everywhere.
 */
export function guidelineHints(manifest: WidgetManifest): WidgetDiagnostic[] {
  const hints: WidgetDiagnostic[] = []
  const removable = Object.values(manifest.settings).some(setting => setting.kind === 'background')
  manifest.layouts.forEach((layout, index) => {
    const base = '/layouts/' + index
    const { footprint } = layout
    // Doc 31 §3: a bare tile draws no surface, so a brand surface and the backdrop go with it.
    if (removable) for (const key of ['backdrop', 'surface'] as const) if (layout[key]) {
      hints.push(hint('GUIDE_BARE_HIDDEN', base + '/' + key, footprint, 'content that survives a bare tile', key,
        `The ${key === 'surface' ? 'brand surface' : 'backdrop'} is hidden while the Owner has the background off. Read $surface.bare if the face needs it.`))
    }
    const padding = layout.padding
    if (padding === 0) {
      hints.push(hint('GUIDE_EDGE', base + '/padding', footprint, 'a named inset with bleed or a backdrop', '0',
        'Content touches the tile edge. Keep the inset, and give only what should reach the edge a bleed, or put it in the backdrop.'))
    } else if (typeof padding === 'number' && !Object.values(namedInsets).includes(padding as never)) {
      const [size, name] = nearest(padding, Object.entries(namedInsets).map(([name, size]) => [size, name] as const))
      hints.push(hint('GUIDE_INSET', base + '/padding', footprint, 'tight, regular or loose', String(padding),
        `${padding} px is close to ${name} (${size}). Use a named inset unless the difference is intentional.`))
    }
    const walk = (value: unknown, path: string): void => {
      if (Array.isArray(value)) { value.forEach((item, i) => walk(item, path + '/' + i)); return }
      if (!value || typeof value !== 'object') return
      const node = value as Record<string, unknown>
      if (typeof node.type === 'string') {
        const modifiers = Array.isArray(node.modifiers) ? node.modifiers as { op: string }[] : []
        if ((node.type === 'text' || node.type === 'value') && modifiers.some(m => m.op === 'bleed')) {
          const at = modifiers.findIndex(m => m.op === 'bleed')
          hints.push(hint('GUIDE_TEXT_BLEED', path + '/modifiers/' + at, footprint, 'text at the inset', node.type,
            'Text should stay at the tile inset. Bleed is for graphics, media and controls.'))
        }
        const size = (node.typography as { size?: number } | undefined)?.size
        if ((node.type === 'text' || node.type === 'value') && typeof size === 'number' && !typeRamp.some(([s]) => s === size)) {
          const [near, role] = nearest(size, typeRamp)
          if (Math.abs(near - size) <= 2) hints.push(hint('GUIDE_TYPE_SIZE', path + '/typography/size', footprint, 'a size on the type ramp',
            String(size), `${size} px is close to ${role} (${near}). Use the ramp size unless the difference is intentional.`))
        }
        // Fraunces has no tabular figures, so a serif number that updates shifts sideways as its digits change.
        const type = node.typography as { family?: string; numerals?: string } | undefined
        const changes = node.type === 'value' || (node.type === 'text' && typeof node.text === 'object')
        if (changes && type?.family === 'serif' && type.numerals !== 'proportional')
          hints.push(hint('GUIDE_SERIF_FIGURES', path + '/typography/family', footprint, 'sans or mono for numbers that update', 'serif',
            'The serif has no tabular figures, so this number shifts as it changes. Use sans or mono, or set numerals to proportional if that is fine.'))
        // Doc 31 §2b: a literal corner that nearly matches the tile's concentric corner should say concentric, so it
        // keeps matching at every zoom, corner setting and shape. Checked where the distance to the tile edge is the
        // inset (or zero when bled all round): the layout's root and its direct children.
        if (layout.shape !== 'capsule' && new RegExp('^' + base + '/(root|backdrop)(/(children/\\d+|cells/\\d+/child))?$').test(path)) {
          const inset = typeof padding === 'number' ? padding : typeof padding === 'object' ? padding.start : namedInsets[padding ?? 'regular']
          const bled = modifiers.some(m => m.op === 'bleed' && (m as { sides?: string }).sides === 'all') || path.endsWith('/backdrop')
          const concentric = Math.max(4, 16 - (bled ? 0 : inset))
          modifiers.forEach((m, at) => {
            const radius = (m as { radius?: unknown }).radius
            if (m.op === 'clip' && typeof radius === 'number' && Math.abs(radius - concentric) <= 2)
              hints.push(hint('GUIDE_CONCENTRIC', path + '/modifiers/' + at + '/radius', footprint, 'concentric', String(radius),
                `${radius} is close to the tile's concentric corner here (${concentric}). Use clip('concentric') so it follows the tile.`))
          })
        }
        // Trimmed text ends at the cap top and baseline. Lowercase ascenders, descenders and accents draw past the box,
        // into whatever sits next to it.
        const { trim, transform } = (node.typography ?? {}) as { trim?: string; transform?: string }
        const literal = typeof node.text === 'string' ? transform === 'uppercase' ? node.text.toUpperCase() : node.text : undefined
        if (node.type === 'text' && trim === 'cap' && literal !== undefined && !/^[0-9A-Z :.,\-–·/]*$/.test(literal))
          hints.push(hint('GUIDE_TRIM_INK', path + '/typography/trim', footprint, 'figures and capitals', JSON.stringify(node.text),
            'Trimmed text ends at the cap top and baseline, so lowercase and accented letters draw past it and can overlap their neighbours. Leave a gap, or trim only figures and capitals.'))
        // Scenes and charts draw their own text at their own scale: the ramp does not apply inside them.
        if (node.type === 'scene' || node.type === 'chart') { walk(node.modifiers, path + '/modifiers'); return }
      }
      for (const [key, child] of Object.entries(node)) if (child && typeof child === 'object') walk(child, path + '/' + key)
    }
    for (const variant of ['backdrop', 'root', 'ambient', 'interactive'] as const) walk(layout[variant], base + '/' + variant)
  })
  return hints
}
