# Getting started with @haku/sdk

For **SDK v3** follow the [isolated Readout walkthrough](../../examples/widget-v3/README.md) and [proposed v3 UI contract](v3/README.md).

## Existing format 2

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

## Define a capability

An extension can define its own capabilities with `defineCapability`. A capability declares the report its resources send and the actions they accept, in the [capability schema](presentation.md#capability-schemas) language. Pass the capability to a widget's inputs, and build controls with `input(name)`. A control then only takes an action the capability declares, with the arguments that action takes, so a typo fails to compile.

```ts
import { Caption, defineCapability, defineWidget, HStack, Label, Value, VStack } from '@haku/sdk'

export const calendar = defineCapability({
  name: 'example.contributions.calendar.v1',
  report: { type: 'object', required: ['login', 'total'], properties: {
    login: { type: 'string', maxLength: 39 },
    total: { type: 'integer', minimum: 0 },
  } },
  actions: {
    refresh: { args: { type: 'object', properties: {} } },
    setRange: { args: { type: 'object', required: ['weeks'], properties: { weeks: { type: 'integer', minimum: 1, maximum: 53 } } } },
  },
})
const contrib = calendar.input('contrib')

export const widget = defineWidget({
  key: 'example.contributions.calendar', release: '1.0.0', title: 'Contributions',
  inputs: { contrib: calendar },
  layouts: {
    '2x2': VStack([
      HStack([Label(contrib.bind('login'))]),
      Value(contrib.bind('total'), { accent: true }),
      contrib.Button('refresh', { icon: 'refresh', label: 'Refresh' }),
      contrib.Button('setRange', { args: { weeks: 4 }, label: 'Month' }),
    ]),
  },
})

export default { calendar, widget }
```

- `contrib.bind('total')` binds a report field. The first field name is checked against the report.
- `contrib.Button(action, { args })` requires each required argument and checks each value's type. An argument can also be bound, such as `contrib.bind('total')`.
- `contrib.Toggle`, `contrib.Slider` and `contrib.Stepper` only accept an action that takes one true or false value, or one number.
- Name a capability with your extension's ID first and a version last. Once installed, a name keeps its schema, so a changed schema needs a new version, such as `.v2`. See [Capabilities](extensions.md#capabilities).

`check` and `build` validate the entry's own capabilities and check its widgets against them. `build` also writes `<name>.capability.json` for each one, ready to list in `haku-extension.json`.

A widget can use a capability another extension defines. Name that extension's `haku-extension.json`, or its capability files, with `--capabilities`, comma-separated for several. Haku also needs that extension installed first.

```bash
node packages/sdk/src/cli.ts check src/index.ts --capabilities ../other-extension/haku-extension.json
```

`preview` takes the same option. For an input without preview data, it generates a report from the capability's schema: every field, lists filled to their limit and numbers spread across their bounds. It also offers every action the capability declares, unless `preview.actions` lists some.

The [contributions example](../../examples/extension-contributions/README.md) is a complete extension: a capability with a `refresh` action, a widget, and an offline adapter that serves made-up data.
