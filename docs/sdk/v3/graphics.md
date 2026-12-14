# Graphics authoring · SDK v3

This is the first working scene slice in the SDK v3 contract. It builds JSON at authoring time; marks contain no callbacks at runtime. The trusted renderer owns geometry evaluation, sizing, clipping and updates. See Linear [15 · Graphics, shared geometry and time](https://linear.app/haku-displays/document/15-graphics-shared-geometry-and-time-hak-174-8ffee1c56ced) and [22 · Milestone 2 implementation plan](https://linear.app/haku-displays/document/22-milestone-2-graphics-foundations-implementation-plan-7666d7451ff8).

## Watch authoring

```ts
import { clock, hand, line, mul, repeat, rotate, scene, stack, text, widget } from '@haku/sdk/v3'

const face = scene([100,100], [
  repeat(60, i => rotate(mul(i,6),50,50,line(50,5,50,9,1,'accent'))),
  hand(clock.hourAngle,28,5,'primary'),
  hand(clock.minuteAngle,14,2,'primary'),
], {equivalent:clock.shortTime,cadence:'minute'})

export default widget('demo.watch','1.0.0','Watch',[],{'4x4':{
  root:stack({axis:'vertical',align:'center',justify:'between',fill:true},
    face,text(clock.shortTime,'label',{family:'mono',size:14,weight:'medium'})),
}})
```

`scene(size, marks, options)` emits one leaf. `repeat` requires a literal count and gives its callback the scoped `$index` reference. `rotate(angle,cx,cy,...marks)` emits a group whose children rotate around the supplied pivot. `hand(angle,endpointY,stroke,paint)` emits a line from the 50,50 center to 50,endpointY. Time angles use clockwise degrees from +X; the hand starts pointing up, so 10:09 resolves to 304.5° and 54°.

The equivalent and visible caption both use host-localized `$clock.shortTime`, while hour and minute angles use the same host civil-time snapshot. Root text can read this one clock value in the Watch scope. Minute cadence asks the host scheduler for updates at minute boundaries; callbacks are not used to advance time. `fallback` supplies a readable equivalent when the host value is unavailable.

## Scene size

`scene([width, height], ...)` draws in logical coordinates that the host scales to fit, keeping the aspect ratio (contain). Use it for dials and faces with a fixed shape, such as the Watch.

`scene('fill', ...)` draws in the CSS pixels the scene receives, with no letterboxing, so one declaration reaches every edge at every footprint and zoom. The host measures the layout box (ignoring CSS transforms, so Studio's canvas scale does not change it), rounds it to hundredths and draws nothing until it is known.

Either way, `sceneSize.width` and `sceneSize.height` (`$scene.width`, `$scene.height` on the wire) read the scene's resolved coordinate size: the logical size of a fixed scene, or the measured pixels of a fill scene. Place marks against them, for example a lit edge at `sub(sceneSize.height, 1.3)` across `sceneSize.width`. Validation cannot know a fill scene's size, so expressions that read it are checked for type and bounded work, and the renderer suppresses geometry that resolves outside the coordinate domain.

### Repeats that follow the size

`repeat(count, body)` takes a literal count. `repeat({ count, max }, body)` takes an expression count, floored and clamped to 0…max, where `max` is a literal that validation charges against the cost budget before anything expands. `sceneSize.unit` is the CSS pixels per layout unit of a fill scene (zoom ÷ 100; 1 in a fixed scene), so a fixed pitch stays true at every zoom. The Blind's slats keep v2's 8-unit pitch this way:

```ts
const pitch = mul(8, sceneSize.unit)
repeat({ count: add(div(sceneSize.height, pitch), 1), max: 120 },
  i => rect(0, mul(i, pitch), sceneSize.width, mul(6, sceneSize.unit), 'levelStrong'))
```

### Dashes and control paints

Lines, arcs and stroked paths accept `dash`: up to eight alternating drawn and gap lengths, each a scene number, so `[mul(4, sceneSize.unit), mul(4, sceneSize.unit)]` stays true at every zoom. A missing or negative length draws the stroke solid.

System paints include `level`, `levelStrong` and `levelFaint`: the lit edge and the strong and faint tints of a filled amount, matching v2 level controls in dark, light and tinted modes. Use them for drawn controls instead of `accent` with opacity.

## Serialized shape

The CLI lowers the example to ordinary versioned JSON. Its scene portion is equivalent to:

```json
{
  "type":"scene",
  "size":[100,100],
  "equivalent":{"ref":"$clock.shortTime"},
  "marks":[
    {"type":"repeat","count":60,"body":{"type":"group","rotate":[{"op":"mul","args":[{"ref":"$index"},6]},50,50],"children":[{"type":"line","from":[50,5],"to":[50,9],"stroke":1,"paint":"accent"}]}},
    {"type":"group","rotate":[{"ref":"$clock.hourAngle"},50,50],"children":[{"type":"line","from":[50,50],"to":[50,28],"stroke":5,"paint":"primary"}]},
    {"type":"group","rotate":[{"ref":"$clock.minuteAngle"},50,50],"children":[{"type":"line","from":[50,50],"to":[50,14],"stroke":2,"paint":"primary"}]}
  ],
  "cadence":"minute"
}
```

## Blind control style

The [Blind example](../../../examples/widget-v3/blind.ts) uses a scene inside a vertical absolute range. `track: 'none'` leaves the range's appearance to its style. The host owns tapping, dragging, release delivery, keyboard, accessibility and action authorization.

- `mapClamp(control.actual, 0, 100, height, 0)` sets the height of a clip over ten slats. The scene equivalent and visible readout use the same authoritative report. A fully open blind has an empty clip. A missing report leaves the slats hidden and shows the position fallback.
- `mapClamp(coalesce(control.draft, control.target), 0, 100, height, 0)` places the intention line. With 30% actual and 80% draft, the clip covers 70% of the drawing and the line is 20% of the way down. The line is omitted when both draft and target are missing.
- Stop is a sibling button in the header, shown when the report advertises Stop support and says Opening or Closing. A Stop activation has its own authorization and command.

The matched-pitch review renders both footprints at 75% and 100%. The candidate reserves header space even while the blind is stationary, so the drawing and position targets begin below the title. Both footprints share one fill scene, so the drawing follows the pointer coordinates of the tile it is in. The v2 reference draws uniformly spaced slats from the top of both tiles Slats keep v2's 8-unit pitch, so the taller tile shows more of them. After release the target is a dashed, dimmer line; under the finger it is solid. Slats use the level paints. A small surface behind the readout keeps the positions legible when an edge crosses the numbers. See the [example verification guide](../../../examples/widget-v3/README.md#verify-the-examples) for the comparison boards.

## Current slice and limits

The public builders currently cover line, arc, rectangle, circle, path, transformed group, repeat and the Watch clock helpers, plus numeric expressions and local gradient/clip definitions. Static declarations lower to the same mark records. Repeat and expression work are bounded in the contract and validated by the host.

Text and image scene marks are outside this slice. The Watch's visible caption is a normal UI text node outside the scene. Second cadence and a suppressible seconds hand are deferred. Linear gradients and expanded invalid-scene diagnostics need further conformance coverage. D3 evaluation is private and no dependency choice is made. Production cost thresholds require calibrated kiosk measurements.
