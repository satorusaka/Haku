# Haku

An open-source, self-hosted platform for customizable smart displays and dashboards.

## Self-hosted deployment

Build the v1 reference stack for a fresh installation behind your HTTPS proxy. The [Docker Compose reference](docs/deployment/README.md) explains setup and recovery. The [v0.1.0-preview.1 prerelease](https://github.com/satorusaka/Haku/releases/tag/v0.1.0-preview.1) includes a setup guide and a private container image for repository collaborators.

## Run the preview app locally

Use Node.js 22.18+ (22.x) or Node.js 24+ and npm. Haku uses PostgreSQL and runs Studio and the display on the same application origin.

```sh
npm ci
cp -n .env.example .env
docker compose up -d --wait postgres
npm run build
HAKU_ORIGIN=http://127.0.0.1:3000 HAKU_FIXTURE=1 npm start
```

Use your own PostgreSQL service by setting `DATABASE_URL` in `.env` and skipping the Docker command. Haku applies its SQL migrations on startup. Open [Studio](http://127.0.0.1:3000/studio/) at the exact configured origin. Use the one-time code printed in the server console to create the owner. The code expires after 30 minutes. Restart Haku for a fresh code before the first owner is created.

The `postgres` service is the opt-in development database. The local startup command enables two simulated lights. Their states reset on service restart. The owner account, paired displays, drafts, publications, and grants persist in PostgreSQL.

1. Create a named display in **Displays**. Open **Pair display** and use its link or QR on the target browser. Confirm pairing there. Keep the launch URL for subsequent kiosk starts.
2. Edit the Home page or add a Grid page. Add a light, choose a resource, and set its zero-based column and row. Use the simulated preview to check the layout. Save a draft or publish the display's pages, page order, and Home together.
3. In **Published controls**, choose **Allow control** for the exact published light. Use the display switch to see the reported value change. The display's **Settings** opens over the current page. Arrow keys, touch swipes, and the navigation buttons move between pages.
4. For offline verification, wait for the display to render, stop Haku, then close and reopen the same browser profile at its launch URL. The service worker serves the shell and IndexedDB provides the last complete matching publication. Saved light values appear Stale and controls are disabled. Restart Haku to resync. **Pair replacement** keeps the publication and revokes the old browser only when the new link is redeemed.

### Home Assistant and OpenID Connect

Set `HAKU_FIXTURE=0`. Generate a 32-byte encryption key with `openssl rand -base64 32`, store it as `HAKU_SECRET`, and keep it with your database backups. Restart Haku and open **Integrations** in Studio. Enter the Home Assistant base URL and a long-lived access token, then select **Test and connect**. Haku discovers `light.*` entities and stores encrypted credentials server-side. Use HTTPS for a remote provider. Configure only the Home Assistant installation you intend Haku to control. The display control grant is a separate step after publishing a bound light.

Ordinary Home Assistant reconnects keep stable resource IDs. Explicitly replacing the connection creates a new integration identity. Rebind affected widgets and grant control for their new resources after publication. A light that is unavailable while its identity is known can stay bound. A removed light requires rebinding.

For optional OpenID Connect, configure the three `HAKU_OIDC_*` values and register `${HAKU_ORIGIN}/api/v1/studio/auth/oidc/callback` as the provider redirect URI. Sign in locally and select **Link identity** in Studio. That identity can then sign in as the same owner. The local sign-in path stays available during an identity-provider outage.

### HTTPS deployment

Use the example [nginx configuration](deploy/nginx.conf) inside nginx's `http` context. Set your hostname, trusted certificate, and private key, and set `HAKU_ORIGIN` to the public HTTPS origin. Keep the Haku listener and PostgreSQL on private interfaces. Configure a unique database password for a persistent installation and protect `.env` and backups. The proxy preserves WebSocket upgrades and leaves enough idle time for the display heartbeat. Use that same origin for Studio, pairing, and launch URLs. A remote kiosk needs trusted HTTPS for its service worker and secure cookies.

## Develop and check

For the standalone fixture, start `npm run dev:studio` and `npm run dev:display` in separate terminals. Open [Studio preview](http://127.0.0.1:5173/) and the [fixture display](http://127.0.0.1:5174/). The built service also serves `/studio/fixture` and `/display/fixture`. The standalone previews each simulate their own light.

Use an 800 × 480 CSS pixel viewport at 100% zoom to see the 10 × 6 reference grid. The renderer reads controls in screen order and preserves the saved coordinates and empty cells. Smaller kiosk viewports scale uniformly and show a calibration hint. That scaling can shrink touch targets, so calibrate the device in Studio for day-to-day use.

```sh
npm run typecheck
npm run build
npm test
HAKU_TEST_DATABASE_URL=postgres://haku:haku-local-only@127.0.0.1:5432/haku npm test
```

The last command also runs the two PostgreSQL-backed tests in temporary schemas. Use a local test database with permission to create schemas. See the [MVP handoff](docs/proposals/mvp-data-and-message-contracts.md) and [Design Language v0.1](docs/design/README.md).

Every pull request runs [Build and contract tests](.github/workflows/build-and-contract-tests.yml) with Node.js 24. The check installs the locked dependencies, type-checks, builds, and runs the full test suite. GitHub Actions supplies `HAKU_TEST_DATABASE_URL` from a disposable PostgreSQL service. The check uses test fixtures and needs no repository secrets or external Home Assistant or OpenID Connect accounts. Relevant changes also run the separate [Compose deployment check](docs/deployment/operations.md#deployment-acceptance).
