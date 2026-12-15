# Widget SDK v3 development lab

Use a separate checkout for the Milestone 1 development lab. The lab accepts simulated resources and development revisions only. Keep clients on the dedicated loopback origins below.

## Run the public widget slice

Use a non-root Unix account, the project's supported Node version, npm, installed workspace dependencies and installed Google Chrome for Playwright’s `chrome` channel. Put `initdb`, `postgres`, `pg_ctl` and `psql` from the same PostgreSQL installation on `PATH`. PostgreSQL requires permission to use shared memory. The lab refuses ambient database and deployment variables including `DATABASE_URL`, `PGHOST`, `HAKU_*`, `COMPOSE_*` and `DOCKER_*`. Run from a fresh shell at the repository root with loopback ports 46330–46332 free.

1. Run `node dev/v3/server.mjs`. The loopback development API uses port 46330. It initializes a **new** empty cluster under a private temporary directory. PostgreSQL listens only on that private Unix socket. The migration role owns the schema, the serving role has limited grants and only development tables are created. No legacy migration, seeds or device sessions are loaded.
2. Run `node dev/v3/clients.mjs` in a second terminal. Use a new browser profile dedicated to the lab. Open Studio at http://127.0.0.1:46331/studio/ and Display at http://127.0.0.1:46332/. Both reserve their exact loopback ports. Never substitute the deployment origin. No production service worker is needed.
3. Run `node dev/v3/build-examples.mjs` to generate the eight widget packages under `examples/widget-v3/dist/`. Import a package JSON in Studio, choose a resource and footprint, then publish a development revision. Open or refresh Display to load it. See [the authoring examples](../../examples/widget-v3/README.md). Fixtures use 12 December 2026 at 10:09:30 in Singapore. The `light` and `dimmer` fixtures expose all four delivery and feedback combinations. `power` has no brightness action and `locked` has no grant.
4. Stop each terminal with Ctrl-C. The API drains its pool and stops only the cluster it created. Restarting clients against the same server keeps the last revision. Each new server invocation uses a fresh database. The stopped temporary directories remain under the OS temporary root. No reset or cleanup command is part of the lab.

The Fastify entry point lives in [apps/server/dev/v3](../../apps/server/dev/v3/). It uses the shared v3 validator and existing capability schemas. Every data request declares widget format 3. Immutable imports and atomic revision changes use PostgreSQL transactions. Intents recheck the active revision and intersect current grants with those originally published. All effects stay in the local reports table. This lab does not implement production sign-in, rollout, calibrated budgets or trusted browser layout certification.

## Motion playground

To try value, chart and glide motion by hand, run `npm run playground:motion` from the repository root and open http://127.0.0.1:46340/ in any browser. It needs no database, server or Studio: each card mounts one widget and changes it from buttons. Switch between full, reduced and off (low power) motion, and slow everything to ¼× or ⅒× to see the curves. It serves the renderer from source, so edits to motion code reload on save. Set `PORT` to use another port. Changes within 1.5 s of the last one snap by design; the **Burst** button shows it.

## Milestone 1 verification

Stop the manual server and clients, then run the local CI entry point from the repository root.

```sh
node dev/v3/verify.mjs
```

It uses the installed tools and stops on the first failed command. It runs workspace type checks, v3 contracts, SDK, renderer, measurement and isolation tests, then builds and compares all eight artifacts from a fresh public SDK consumer. It sets `V3_POSTGRES_TEST=1` for the API tests, runs the Chrome material, layout and Up Next checks, exercises the Studio-to-Display journey, and generates the comparison boards.

Open `examples/widget-v3/dist/evidence/index.html` locally after verification. Look under `examples/widget-v3/dist/evidence/` for `results.json` and paired Studio and Display captures, Up Next captures under `calendar/`, and `review.json` with `review-*.png` boards for dark, light and tinted at 75% and 100%. Inspect the recorded fit findings and boards as part of visual review. The evidence covers the development fixtures and profiles. See the [Milestone 1 visual parity inventory](../../docs/sdk/v3/parity.md) for the reference coverage.

Run individual checks when iterating on one area.

```sh
node --test dev/v3/stack.test.mjs
V3_POSTGRES_TEST=1 node --test apps/server/test/v3-development.test.mjs
node dev/v3/e2e.mjs
```

The database test uses two concurrent private clusters, synthetic sentinel rows, simulated commands, stale readers, invalid bindings, revoked actions and an API restart against the same database. Without the opt-in, the database case is skipped. The format-handshake test still runs.

## Optional separate Compose database rehearsal

This is an independent PostgreSQL 18 bootstrap check. The development API above deliberately cannot connect to it. Docker Compose must be available through a local Docker socket. Use the wrapper alone, never the repository's deployment Compose project.

```sh
node dev/v3/stack.mjs init rehearsal 46431
node dev/v3/stack.mjs config rehearsal
node dev/v3/stack.mjs check rehearsal
node dev/v3/stack.mjs start rehearsal
node dev/v3/stack.mjs status rehearsal
node dev/v3/stack.mjs stop rehearsal
```

Run `start` again to use the same rehearsal volume. A second slot must use its own name and pair of free browser ports. The first port in this example reserves a proposed client origin for preflight only. No browser or app is started by the Compose wrapper.

The wrapper generates Compose JSON on stdin, excludes inherited Compose files and uses a pinned image digest with no local build tags. Each slot has a random project ID, project-scoped volume and internal network, no published database ports, and independent random credentials under private, ignored `.env.local/`. The only source bind is the repository's read-only PostgreSQL role initializer. The browser profile, scope, cache prefix and IndexedDB names printed by the wrapper are per-slot reservations. Do not copy slot metadata across checkouts. Only the named database service is stopped. There is no deletion or data-reset operation.

## Trusted development measurement

The server builds an in-memory library from the checked-out React renderer, styles and embedded curated fonts. Publication requires Playwright and local Chrome. The server launches a fresh browser with service workers disabled and network requests blocked. It supplies the validated revision as data, waits for fonts and layout, and calls the same layout inspector as Studio. Missing or invalid evidence leaves the package preview-only. A client cannot submit an approval flag or its own measurement.

The submitted locale, font, hour cycle, appearance and motion settings form one target profile. At the selected footprint the worker evaluates both orientations, 75% and 100% zoom, and interactive and ambient content including root fallback. The stored evidence includes measured bounds and node paths, renderer and font bundle hash, browser version, and a digest covering those inputs plus registry, artifact, settings, environment, grants and reports. A changed report during measurement invalidates the attempt. A failure preserves the previously active revision. New live values that no longer fit produce a labelled runtime fallback. Restart the dedicated lab process after changing renderer source to rebuild its worker bundle.

Open the Studio **Layout** disclosure to inspect available and required bounds, alternatives, removals and coverage. **Overview** renders the active development revision read-only. The lab performs no production certification. A different browser, hardware font fallback or target profile still needs parity evidence. Run `node --test apps/server/test/v3-measurement.test.mjs` for deterministic evidence checks. The opt-in database test substitutes a controlled measurement callback for failure injection. The browser journey uses the actual worker.
