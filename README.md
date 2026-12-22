# Haku

An open-source, self-hosted platform for customizable smart displays and dashboards.

## Self-hosted deployment

Build the v1 reference stack for a fresh installation behind your HTTPS proxy. The [Docker Compose reference](docs/deployment/README.md) explains setup and recovery. The [v0.1.0-preview.1 prerelease](https://github.com/satorusaka/Haku/releases/tag/v0.1.0-preview.1) includes a setup guide and a private container image for repository collaborators.

### HTTPS deployment

Use the example [nginx configuration](deploy/nginx.conf) inside nginx's `http` context. Set your hostname, trusted certificate, and private key, and set `HAKU_ORIGIN` to the public HTTPS origin. Keep the Haku listener and PostgreSQL on private interfaces. Configure a unique database password for a persistent installation and protect `.env` and backups. The proxy preserves WebSocket upgrades and leaves enough idle time for the display heartbeat. Use that same origin for Studio, pairing, and launch URLs. A remote kiosk needs trusted HTTPS for its service worker and secure cookies.

## Run Haku locally

Run the same Compose stack on your machine. Follow the [Compose reference](docs/deployment/compose.md), with `HAKU_ORIGIN` set to a trusted HTTPS origin, such as a local reverse proxy. Studio and the display then share that origin. First-time setup offers [Weather and calendars](docs/deployment/weather-and-calendars.md), Home Assistant and other integrations. Connect optional OpenID Connect from Studio.

To run the server outside Docker, start `npm start` (which runs `serve-v1`) against your own PostgreSQL after `migrate-v1`. [Server v1 delivery](docs/proposals/server-v1/delivery.md) lists the settings.

## Develop and check

For the standalone fixture, start `npm run dev:studio` and `npm run dev:display` in separate terminals. Studio's dev server proxies the API to a running v1 server (`HAKU_DEV_SERVER`, default `https://127.0.0.1:8443`). Open [Studio preview](http://127.0.0.1:5173/) and the [fixture display](http://127.0.0.1:5174/). The built service also serves `/studio/fixture` and `/display/fixture`. The standalone previews each simulate their own light.

Use an 800 × 480 CSS pixel viewport at 100% zoom to see the 10 × 6 reference grid. The renderer reads controls in screen order and preserves the saved coordinates and empty cells. Smaller kiosk viewports scale uniformly and show a calibration hint. That scaling can shrink touch targets, so calibrate the device in Studio for day-to-day use.

```sh
npm run typecheck
npm run build
npm test
HAKU_V1_TEST_DATABASE_URL=postgres://user:password@127.0.0.1:5432/haku_test npm test
```

The last command also runs the PostgreSQL-backed tests. Use a disposable database whose login can create test databases and roles. See the [Design Language v0.1](docs/design/README.md).

Every pull request runs [Build and contract tests](.github/workflows/build-and-contract-tests.yml) with Node.js 24. The check installs the locked dependencies, type-checks, builds, and runs the full test suite. GitHub Actions supplies `HAKU_V1_TEST_DATABASE_URL` from a disposable PostgreSQL service. The check uses test fixtures and needs no repository secrets or external Home Assistant or OpenID Connect accounts. Relevant changes also run the separate [Compose deployment check](docs/deployment/operations.md#deployment-acceptance).
