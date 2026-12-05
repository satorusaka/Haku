# ADR-036 · Device parts and option icons from the integration

**Status** · Accepted by the project owner on 4 December 2026. Amends [ADR-033](ADR-033-generic-controls-and-basic-widgets.md) (what reports the generic controls), [ADR-016](ADR-016-v1-extensions.md) (the adapter's resource description) and [ADR-031](ADR-031-widget-sdk-and-style-system.md) (the capability schema language gains maps). Amended on 6 December 2026, accepted by the project owner: an option without a label is shown made readable.

## Context

The generic controls (ADR-033) reach the display through one capability per resource: a Slider binds to a resource's `control.level.v1`, a Mode to its `control.mode.v1`. Home Assistant entities that are more than one control don't fit. A climate entity reports its hvac mode, fan mode, swing and target temperature together in `climate.control.v1`, and a media player reports its volume inside `media.playback.v1`. Only the purpose-built Climate and Media widgets can use those parts. An Owner can't put a fan-mode row or a volume slider on a page by itself. Some parts aren't mapped at all: climate presets, fan presets, a media player's source.

Mode also decides option icons and labels itself. Its built-in map is keyed by option name only (`auto` → `climate-auto`, `fan_only` → "Fan"), because a `control.mode.v1` report carries nothing but names. The same name means different things on different devices: `auto` on a fan's preset row means automatic speed, and the thermometer Mode draws for it is wrong. The integration knows which entity and which attribute an option came from, and Home Assistant ships icons and translated names for the options of its own entity types. Mode doesn't.

A resource reports each capability once (observations are keyed by resource key and capability), so a climate entity can't simply report `control.mode.v1` four times.

## Decision

### One resource per device part

An adapter may describe a resource that is one part of a device. Its key is the device's key, `#`, and the part's name: `climate.bedroom#fan_mode`. Its label is the device's name and the part's, "Bedroom AC · Fan mode". A new optional field on the adapter's resource description, `partOf`, names the device's key. A part reports exactly one generic capability (`control.mode.v1`, `control.level.v1`, `control.number.v1` or `control.power.v1`) and accepts that capability's actions, which the adapter turns into the same service calls the device's own capability uses.

A part is a resource like any other: Studio lists it in the resource picker for widgets of its capability, a widget binds to it, writes go through the same write policy (ADR-025), and the Owner can turn it off on the integration page on its own. It is listed only while the device offers it: a climate entity without fan modes has no fan-mode part. Its availability follows the device's.

The device keeps its combined capability (`climate.control.v1`, `media.playback.v1`), so Climate, Media and published revisions are unchanged.

Studio uses `partOf` to show a part under its device on the integration page and to search parts by the device's name. The picker already shows only resources with the widget's capability, so a Mode's picker gains the mode parts and nothing else.

We considered letting a resource report the same capability more than once, each under a part name. Every binding, observation, invocation and the write policy would have had to carry the part name. Part resources need none of that.

### Option icons and labels come with the report

The `control.mode.v1` report gains two optional maps, each keyed by option and at most 16 entries. An option the integration has nothing for is left out:

- `icons`: the Haku icon the integration suggests for an option.
- `labels`: the name the integration gives an option, up to 64 characters.

They are maps keyed by option rather than lists in the order of `modes`, so a reader looks an option up instead of lining up positions, and an adapter that reorders or trims `modes` can't shift an icon onto the wrong option. The capability schema language (ADR-031) gains a `map` type for this: values of one schema under text keys of 1 to 64 characters, with a required `maxEntries` (at most 400) so the largest report stays bounded. Extension capabilities can use it too. An adapter sends a map only when it has something for at least one option.

A segmented control picks an option's icon in this order: the Owner's pick (the `iconSetting`, HAK-151), the report's `icons`, the node's `icons`, the fixed choice's icon. Labels go the same way: the report's `labels`, then the node's `labels`, then the option itself with the node's `case`. The node's maps stay for sources that send none, such as an extension adapter that leaves them out, but a built-in package doesn't guess them from names. Mode drops its built-in icon and label maps.

The Home Assistant adapter fills both maps per attribute, not per option name: climate hvac modes, fan modes, swing modes and presets, and fan presets each have their own table. The tables cover standard options and known integration values, including the WF-RAC fan and louver modes. Studio's Options and Icons settings show the reported labels and save settings by the original option values. An option without a label shows its own name made readable, so `fan_only` reads "Fan only" (amended 6 December 2026); saved settings still key by the original name. Home Assistant's icons and translations (each integration's `icons.json` and translation strings, served to its frontend over the websocket API) may later fill these maps for options our tables don't know, including integration-specific `select` options. A spike checks the websocket commands and how Home Assistant's icon names map to the Haku icon set before we depend on them.

### First parts

The Home Assistant adapter lists these parts first:

| Device | Part | Capability | Mapped today |
| --- | --- | --- | --- |
| climate | `hvac_mode` | `control.mode.v1` | inside `climate.control.v1` |
| climate | `fan_mode`, `swing_mode`, `swing_horizontal_mode` | `control.mode.v1` | inside `climate.control.v1` |
| climate | `preset_mode` | `control.mode.v1` | no |
| climate | `temperature` (target) | `control.number.v1` | inside `climate.control.v1` |
| fan | `preset_mode` | `control.mode.v1` | no |
| media_player | `volume` | `control.level.v1` | inside `media.playback.v1` |

Later candidates: climate target humidity, a media player's source and sound mode, a fan's direction and oscillation, a light's effect. Humidifier, water heater and vacuum entities aren't mapped at all and need their own decision.

## Consequences

- An Owner can place any listed part of a device with the basic widgets: a fan-mode row, a preset row, a volume slider.
- Option icons and names follow the device that reports them, so `auto` on a fan no longer draws a thermometer.
- The resource list grows by a few parts per climate entity and media player. Grouping parts under their device keeps the integration page readable.
- The `control.mode.v1` report and the adapter's resource description change shape. Both changes are optional fields, so existing adapters and reports stay valid.
- Mode's next release drops the built-in maps. Until the adapter sends icons and labels, Mode on a Home Assistant select shows plain option names unless the Owner picks icons.
