# Haku Studio foundation

From the repository root, run `npm ci` and `npm run dev:studio-web`, then open [the development gallery](http://127.0.0.1:5176/studio/__kit). The production build serves sign-in, Displays, and Display Overview under `/studio/` when deployed on the configured Server v1 HTTPS origin. The gallery and Vue fixture entry are included in development and the separate Playwright build.

## Components and styling

Install components on demand from the [Coss registry](https://coss.com/ui) into `src/components/ui`. The initial collection contains Button, Dialog, Menu and Toast, plus the Spinner and ScrollArea dependencies. Imported paths use the Studio aliases in `components.json`. Keep registry color additions in the scoped Studio theme. The upstream MIT notice accompanies the component sources.

The Studio document body owns the theme, including Coss portals mounted to the body. The saved preference applies before React mounts. Coss supplies the generic roles, Inter and Geist Mono. The Haku shell frames the inset Coss canvas. Use `Button variant="jade"` for the main action. See [ADR-022](../../docs/decisions/ADR-022-studio-component-system.md) and the [scoped color references](../../docs/design/handoff/tokens.css).

Each widget preview needs its own Display styling boundary. The gallery frames the existing light fixture at its native pixel size in a separate document. That entry imports the fixture and its renderer stylesheet. The packaged Vue clients continue to serve the reference workflows.

## Checks

Run `npm run typecheck`, `npm run build` and `npm test` from the root. Run `npm run test:visual -w @haku/studio-web` with Google Chrome installed, or set `HAKU_CHROMIUM` to a Chromium executable. Playwright starts both the Studio visual build and the reference Display fixture. It checks the gallery at 1440, 768 and 390 px in both themes, exercises the overlays by keyboard and compares the preview widget with the 800 × 480 Runtime fixture.

The snapshots cover the development gallery, Displays, and the creation and pairing overlays. The pairing checks decode the rendered QR with Chrome offline and exercise clipboard fallback, focus return, and dismissal. Owner approval of the four representative screens follows [the Studio visual gate](../../docs/design/validation.md#studio-visual-approval).

## Shell review

Open [the shell fixture](http://127.0.0.1:5176/studio/__shell/displays) for Owner navigation or append `?role=editor` for the Editor view. At desktop widths, collapse the 240 px sidebar with its footer button or Ctrl/⌘+B. At widths below 1024 px, use the compact header to open navigation. The account button switches themes. The fixture uses sample displays and keeps its links within the gallery. Production navigation exposes Displays.

## Displays and pairing fixture

Use **New display** to create a fixture display and open pairing. The row menu reopens pairing and links to Display Overview. Open [the empty Displays fixture](http://127.0.0.1:5176/studio/__shell/displays?empty=1) to start with no displays. Created rows last for the current fixture visit. The pairing link uses the reserved `haku.example` host.

Open [Kitchen panel Overview](http://127.0.0.1:5176/studio/__shell/displays/kitchen-panel) for a paired display. Display names and the row menu both open the Overview. Owners can copy the fixture launch URL, open pairing, or revoke the fixture pairing. Append `?role=editor` for the Editor view. Controls, Pages, Diagnostics, and the editor/preview actions are disabled in this fixture.

## Live Server v1 flow

Run `npm run rehearse --workspace @haku/studio-web` to verify local and OIDC sign-in, display creation, pairing and Overview, and Owner Integrations against a disposable server. See the [rehearsal guide](e2e/README.md) for the interactive preview, HAK-92 cases, and Home Assistant test provider. The Server v1 reference-client deployment remains the entry point for bootstrap, invitations and OIDC account linking.
