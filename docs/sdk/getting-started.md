# Getting started with @haku/sdk

`@haku/sdk` builds widget packages in [format version 2](presentation.md#package-format-version-2) ([ADR-031](../decisions/ADR-031-widget-sdk-and-style-system.md)). Builders produce data only. Validation uses the same rules as server import, and the preview uses the same renderer as the display.

## Write a widget

```ts
import { bind, defineWidget, fallback, format, Label, setting, Toggle, Value, VStack } from '@haku/sdk'

export default defineWidget({
  key: 'example.lamp', release: '1.0.0', title: 'Lamp',
  inputs: { light: 'light.power.v1' },
  settings: { label: 'Lamp' },
  layouts: {
    '2x2': VStack([
      Label(setting('label')),
      Value(fallback(format.percent(bind('light.level')), bind('light.isOn')), { accent: true, transition: 'numberRoll' }),
      Toggle('light', 'setPower', bind('light.isOn')),
    ]),
    '1x1': Toggle('light', 'setPower', bind('light.isOn')),
  },
  // Sample data for the preview. Not part of the package.
  preview: { inputs: { light: { isOn: true, level: 64 } }, actions: { light: ['setPower'] } },
})
```

- Declare one layout for each footprint the widget supports. Studio offers only those footprints.
- Text takes a type role (`Label`, `Title`, `Caption` or `Text`), never a size or font.
- Colours are semantic tokens such as `'accent'` or `'success'`, `palette('name')` from your palette, or `ramp(...)` for heatmaps and meters. Mark parts that should take the display's tint with `accent: true`.
- Controls name an input and an action that its capability declares.

The built-in Light, Clock, Date and Text in [`packages/sdk/builtins`](../../packages/sdk/builtins) are written this way.

## Check, preview and build

```bash
node packages/sdk/src/cli.ts check path/to/widget.ts
```

```bash
node packages/sdk/src/cli.ts preview path/to/widget.ts
```

```bash
node packages/sdk/src/cli.ts build path/to/widget.ts --out dist
```

- `check` validates and prints each problem with its node path and the limit it breaks.
- `preview` serves a page on port 5180 that shows every layout in Solid and Glass, light and dark, Tinted, Low power and 200% zoom, using your preview data. It reloads as you save, and pressing a control shows the command it would send.
- `build` writes `<key>.widget.json` for each widget the entry exports. An entry can export a single `defineWidget` result or a record of them.

An extension that defines its own capabilities passes its capability files with `--capabilities contributions.capability.json`, comma-separated for several. Each file holds one capability in the [capability schema](presentation.md#capability-schemas) language, and `check` reports schema problems before it checks the widgets.
