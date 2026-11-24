# React Studio preview

Run `npm run dev:studio-web` from the repository root and open `/__kit` for themed controls. The shell and page template fixtures live at `/__kit/shell` and `/__kit/templates`.

The React build uses `/studio/`. On a disposable HTTPS origin, serve the build from `dist` under that path with an HTML fallback for Studio routes. Forward `/api/v1`, `/health`, and `/display` to the matching v1 server, with `HAKU_ORIGIN` set to the browser’s HTTPS origin. Keep the bundled Studio callback mode enabled so OIDC returns to `/studio/`. Provision the Owner and Editors through the existing v1 setup paths before opening the React preview.

## Checks

- `npm run test:visual --workspace @haku/studio-web` captures the kit, shell, and templates in Chromium.
- `VITE_HAKU_REFERENCE_V1=1 npm run build` builds the preview and the v1 reference display. Then `npm run test:v1 --workspace @haku/studio-web` starts a disposable PostgreSQL cluster and HTTPS gateway, exercises the workflow with real Server v1, and saves screenshots. Use a supported Node version with Argon2id, OpenSSL, and PostgreSQL’s `initdb` and `pg_ctl` on the path, or set `HAKU_PG_BIN` to their directory.
- Both checks use installed Playwright Chromium. Set `HAKU_CHROMIUM` to use a particular Chrome or Chromium executable and `HAKU_STUDIO_SCREENSHOTS` to choose a screenshot directory.

The live fleet uses fields available from the display list API. Overview loads configuration and Owner-only pairing details. The flow ends at Overview and includes pairing replacement. Explicit revocation, the editor, and publication are follow-on work.
