# Presets

A preset is a ready-made use of a widget, such as **Batteries** for a bar chart or **Humidity** for a Readout (HAK-491).
Studio's Add widget panel lists each preset as an entry of its own, named with its widget ("Humidity · Readout"), in
the widget's category. A preset is never a widget of its own: adding one adds the widget itself, with the preset's
setting values in place of the declared defaults, and keeps the preset's key on the placed widget.

## Declaring presets

Presets live in the widget package, so any widget, built-in or from an extension, can offer them. Add them with
`presets()` on the finished package, after `preview()`:

```ts
import { presets, preview } from 'haku-sdk/widgets'

export default presets(preview(base, sample), [{
  key: 'humidity', title: 'Humidity',
  settings: { label: 'Humidity', icon: 'humidity_percentage', digits: 0 },
  suggest: { deviceClass: ['humidity'], words: ['humidity'] },
  preview: { reports: { sensor: { value: 54, digits: 0, unit: '%', deviceClass: 'humidity' } } },
}])
```

| Field | Meaning |
| --- | --- |
| `key` | Unique in the package: a letter, then letters, digits, `-` or `_` (up to 64). Kept on the placed widget as `preset`. |
| `title` | The preset's name in the Add widget panel. |
| `settings` | Values over the declared defaults: name, icon, colour, scale, goal or limit, sort, period. Each must be a declared setting and an allowed value (`PRESET_SETTING`). |
| `suggest` | Hints at the resources that suit it (below). Optional. |
| `preview` | Sample reports and settings for the preset's card, over the widget's own preview at every footprint (checked like a preview sample). The preset's `settings` show on the card too. |

A package offers up to 16 presets, each with its own key (`INVALID_SHAPE` otherwise; an empty list is left out).

## Suggested resources

`suggest` ranks resources; it never limits them. Any resource with the input's capability can still be bound. In the
resource picker, the resources that match lead in a **Suggested** group, and the rest follow by integration as usual.
A resource matches when it meets any hint given:

- `deviceClass`: one of the provider's device classes, such as Home Assistant's `battery`, `temperature`, `humidity`,
  `energy` or `duration` (lower_snake_case, up to 32 characters). Resources carry it in Studio's resource listing as
  `deviceClass` (adapters send it on the catalog resource; Home Assistant sends the entity's `device_class`); a sensor's
  current report may carry it too.
- `unit`: one of the units its current report carries, exactly, such as `%` or `kWh`.
- `words`: whole words (or a run of them, such as `time left`) in its name, in any case.

`input` names the input the hints are for; without it they apply to every input (`PRESET_INPUT` when it names none).
Each kind takes up to 12 hints.

A placed widget that names a preset its package no longer offers just loses the suggestions. Only Studio reads `preset`;
the display ignores it.

## How Studio uses a preset

- **Listing.** Each installed widget lists once for itself and once per preset (`withPresets`). A preset's entry is the
  widget's definition with `presetManifest(manifest, preset)`: the preset's settings as defaults and its sample in the
  preview, so its card is the widget drawn as it will start.
- **Adding.** `newWidget` starts the widget from those defaults and sets `preset` to the preset's key.
- **Drawing.** An unbound input of a preset's widget draws the preset's sample on the canvas, as its card did.
- **Binding.** Binding a resource treats the preset's settings as the defaults: a name and icon still at the preset's
  follow the resource, as a fresh widget's would.

## Built-in chart presets

`examples/widgets/presets.ts` exports `chartPresets` by widget key: Batteries (`haku.category-bars`), Room temperatures
(`haku.columns`), Washer (`haku.gauge`, tick style) and Energy today (`haku.usage-bars`). Each widget attaches its list
with `presets(…, chartPresets['<key>'])`; rename a setting key there if the widget declares it otherwise, as validation
names any it doesn't know.
