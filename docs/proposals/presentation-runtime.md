# Presentation runtime proposal

**Status:** Proposed. This sketch illustrates the direction in [ADR-007](../decisions/ADR-007-presentation-runtime.md). Names, fields, and versioning are examples.

## Illustrative authoring and compilation

```ts
import { bind, defineWidget, Text, Value, VStack } from "@haku/sdk";

export default defineWidget({
  id: "room-temperature",
  presentations: {
    small: VStack([
      Text("Living Room", { role: "secondary" }),
      Value(bind("room.temperature"), { unit: "°C" }),
    ]),
  },
});
```

For this example, assume the definition declares a numeric `room.temperature` input and maps `small` to an allowed footprint. The SDK package name is provisional. The subtree produced by the builder could look like this:

```json
{
  "type": "vstack",
  "children": [
    { "type": "text", "text": "Living Room", "role": "secondary" },
    { "type": "value", "binding": "room.temperature", "unit": "°C" }
  ]
}
```

A versioned presentation document would carry this tree plus the metadata necessary to validate it. The trusted renderer reads current values from resolved bindings. When the temperature changes, the value updates inside the same tree. Conditions and bounded repeaters can select or repeat declared subtrees.

## Validation before adoption

- Validate an [MCP-authored monitoring component](../architecture/mcp-authoring.md) with the same schema and renderer as an SDK-built component. Confirm that invalid documents return actionable diagnostics.
- Express the [four reference components](../sdk/developer-tooling.md) using public templates and primitives.
- Verify fitting at declared footprints and named slots, including long text, missing data, and unavailable integrations.
- Evaluate binding and expression limits, diagnostics, timing, and compatibility before freezing a schema.
- Prototype the adapter boundary independently of rendering. Review credential and network scoping and the deployment cost of restriction before selecting a host.

Open choices include exact schema, migration and versioning rules, minimum primitives, composition reuse, collection bounds, variant selection, and runtime isolation. See the [presentation specification](../sdk/presentation.md) and [security model](../architecture/security-model.md).
