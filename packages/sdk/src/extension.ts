// What `haku.config.ts` exports: everything about an extension except its built files. `haku build` turns it into the
// release Haku installs (haku-extension.json and the files it lists).
import type { V2CapabilityDefinition, v1ExtensionManifestSchema } from '@haku/contracts'
import type { ComplicationManifest, WidgetManifest } from '@haku/contracts/widgets'
import type { z } from 'zod'

type ManifestInput = z.input<typeof v1ExtensionManifestSchema>
/** One value the Owner enters for a connection, such as an API key. */
export type ExtensionSetting = NonNullable<NonNullable<ManifestInput['connection']>['settings']>[number]
/** A report shape the extension adds, named `<extension id>.<name>.v<number>`. */
export type CapabilityDefinition = V2CapabilityDefinition

export type ExtensionConfig = Pick<ManifestInput, 'id' | 'title' | 'description' | 'icon' | 'credit' | 'repository' | 'version'> & {
  /**
   * The oldest Haku the extension works on, such as '0.2.0'. An older one won't install it, and offers an earlier
   * release that works. `haku build` says when something the extension uses needs a newer Haku.
   */
  haku: string
  /** The extension's own icon: a 512×512 PNG, relative to haku.config.ts. Studio shows it in place of `icon`. */
  iconFile?: string
  /**
   * A folder of the extension's own icons, relative to haku.config.ts: `<name>.svg` on a square canvas, an optional
   * `<name>.fill.svg` for its filled version, and an optional `icons.json` of labels and search words
   * (`{ "bus_double_deck": { "label": "Double-decker bus", "keywords": ["bus"] } }`). Any widget names one as
   * `'<extension id>:<name>'`; the widget or the display colours it, like a Material Symbol. `haku build` refuses
   * strokes, gradients, opacity, text and pictures: outline and flatten them first.
   */
  icons?: string
  /**
   * A folder of pictures for the extension's own widgets, relative to haku.config.ts: `<name>.png`, `.webp` or `.svg`,
   * and `<name>.dark.<kind>` for dark screens. They keep their colours, such as a logo; `haku build` draws an SVG into a
   * PNG. A widget shows one with `image('<extension id>:<name>', fallback)`. No other extension's widgets may.
   */
  images?: string
  /** Widgets built with `haku-sdk/widgets`. */
  widgets?: WidgetManifest[]
  /** Small readings for the places on Full Pages, made with `defineComplication`. */
  complications?: ComplicationManifest[]
  capabilities?: CapabilityDefinition[]
  settings?: ExtensionSetting[]
  /**
   * The API key the connection signs in with: the secret setting that holds it, and the page that creates one, as a
   * `url` on the web or a `path` on the server whose address the Owner types in another setting.
   */
  apiKey?: NonNullable<ManifestInput['connection']>['apiKey']
  /** Code Haku runs in its sandbox, and everything it may reach. The Owner approves this before installing. */
  runtime?: Omit<NonNullable<ManifestInput['runtime']>, 'module'> & {
    /** The module's entry file, relative to haku.config.ts. */
    module: string
  }
}

/** Describes an extension. Export it as the default of `haku.config.ts`. */
export function defineExtension(config: ExtensionConfig): ExtensionConfig {
  return config
}

/** Types a capability definition, so its schema is checked as you write it. */
export function defineCapability<const Definition extends CapabilityDefinition>(definition: Definition): Definition {
  return definition
}
