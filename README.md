# Haku

An open-source, self-hosted platform for customizable smart displays and dashboards.

## Run the light fixture

Use Node.js 22.18+ (22.x) or Node.js 24+ and npm. From the repository root, run `npm ci`, then run the two dev servers in separate terminals.

| App | Command | Local URL |
| --- | --- | --- |
| Studio preview | `npm run dev:studio` | [localhost:5173](http://127.0.0.1:5173/) |
| Browser display | `npm run dev:display` | [localhost:5174](http://127.0.0.1:5174/) |

Set each browser viewport to 800 × 480 CSS pixels at 100% zoom. Both apps should show the Kitchen light in the top-left 2 × 2 cells of a fixed 10 × 6 grid. Inspect the empty grid area and use the Power switch twice to see the status change from Off to On and back. Reloading resets that app's simulated light to Off.

Run `npm run typecheck`, `npm test`, and `npm run build` to check both apps and the shared code.

## Fixture contracts

The apps use the same versioned JSON definition, published configuration shape, and initial light report. The published configuration validator checks the explicit placements and definition footprints. The definition validator accepts the four light primitives and bounds the tree to 32 nodes and eight levels, with up to 16 declared footprints.

The renderer emits `{ instanceId, action: "setPower", args: { isOn } }` and reads status from the reported state. The fixture handler immediately updates that report in memory. The future display command adapter can add the revision and command IDs from the app's session and command lifecycle. See the [MVP data and message contracts](docs/proposals/mvp-data-and-message-contracts.md).

Owner setup, pairing, PostgreSQL publication, WebSocket sync, offline recovery, and Home Assistant control are later slices. See the [project documentation](docs/index.md) for the architecture and accepted decisions.
