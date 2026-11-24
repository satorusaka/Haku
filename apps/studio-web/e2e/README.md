# Studio web · real-server rehearsal (opt-in)

This rehearses the first flow (HAK-84, slice 5) against a disposable Server v1. Under D5 the
rehearsal runs on an isolated HTTPS origin:

- `/studio/` serves this app's build (`npm run build -w @haku/studio-web`, then `apps/studio-web/dist`).
- Every other path reaches Server v1, so `/api/v1`, `/health` and `/display/:id` (the Vue Display
  Runtime) work, and the existing OIDC callback to `/studio/` lands on the React app unchanged.

## Try Studio by hand (Docker)

```bash
npm run serve:disposable -w @haku/studio-web
```

This starts the same disposable server as the rehearsal on `https://127.0.0.1:8443/studio/` and
keeps it running, with an Owner (`kai`), an Editor (`mika`, Home only) and one display in each
Space. Press Ctrl+C to stop it; the database container and certificate are deleted. Set
`HAKU_REHEARSAL_PORT` to use another port.

## Run it locally (Docker)

```bash
npm run rehearse -w @haku/studio-web
```

`e2e/rehearse.sh` does the following, then tears everything down:

1. Builds the display runtime in v1 mode and Studio.
2. Creates throwaway TLS and a disposable `postgres:18.7-bookworm` container.
3. Migrates and starts Server v1 in-process.
4. Fronts it with an HTTPS origin that serves `/studio/` from this build.
5. Bootstraps the Owner (`kai`), creates a second Space and seeds one display in each Space.
6. Invites and redeems an Editor (`mika`, Home only) through the v1 invitation flow.
7. Runs the suite below against it.

## Run it against your own disposable server

Provision accounts with the existing v1 flows: bootstrap the Owner with the console setup code, and
invite an Editor to some Spaces but not all. Never point this at a production install.

```bash
HAKU_E2E_ORIGIN=https://127.0.0.1:8443 \
HAKU_E2E_INSECURE_TLS=1 \
HAKU_E2E_OWNER_USERNAME=kai HAKU_E2E_OWNER_PASSWORD='…' \
HAKU_E2E_EDITOR_USERNAME=mika HAKU_E2E_EDITOR_PASSWORD='…' \
HAKU_E2E_OIDC_ISSUER=https://dev-idp.example \
npm run test:e2e -w @haku/studio-web
```

What it checks:

- **Local sign-in:** the Owner signs in.
- **New display and first pairing:** the Owner creates a display, a second browser profile opens the
  pairing link on the display runtime and confirms it, Studio shows the display as paired, and
  **View display details** opens Overview.
- **Replacement:** the existing pairing stays active while the new link is pending; redeeming the link
  activates the new pairing and revokes the old one.
- **Editor isolation:** the Editor sees only displays in their Spaces, and New display is disabled.
- **OIDC:** sign-in hands off to the configured issuer. Finishing the OIDC sign-in needs a person at
  the identity provider.

Link expiry and a failed link request after a successful creation can't be forced on a real server
without waiting ten minutes or breaking it, so the mocked visual suite covers them
(`visual/first-flow.visual.ts`).
