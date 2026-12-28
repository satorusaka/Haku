# Contributing to Haku

Report a bug or suggest something in [GitHub issues](https://github.com/satorusaka/Haku/issues). Report a security problem [privately](SECURITY.md).

To make an extension, you don’t need this repository: start with [Make an extension](apps/docs/content/extend/make-an-extension.md).

Before changing Haku itself, read the [documentation for people who work on it](docs/index.md).

## Run Haku locally

Run the same Compose stack on your machine from a [source build](docs/deployment/README.md#build-from-source), and open `http://localhost:3000`. First-time setup offers [Weather, calendars, Home Assistant and other integrations](apps/docs/content/use/integrations/index.md). Connect optional OpenID Connect from Studio.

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

Every pull request, and main after each merge, runs [Build and contract tests](.github/workflows/build-and-contract-tests.yml) with Node.js 24. The check installs the locked dependencies, type-checks, builds, and runs the full test suite. GitHub Actions supplies `HAKU_V1_TEST_DATABASE_URL` from a disposable PostgreSQL service. The check uses test fixtures and needs no repository secrets or external Home Assistant or OpenID Connect accounts. Relevant changes also run the separate [Compose deployment check](docs/deployment/README.md#deployment-acceptance).
