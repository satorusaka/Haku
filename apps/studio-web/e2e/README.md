# Disposable Server v1 rehearsal

From the repository root, run `npm ci` and `npm run rehearse --workspace @haku/studio-web`. The rehearsal requires Docker, OpenSSL, and Google Chrome. It builds React Studio and the reference v1 Display Runtime, starts a throwaway PostgreSQL instance and a loopback HTTPS origin, and runs the Chrome tests. It provisions the Owner and Editor through Server v1 setup and invitation routes and discards the database and TLS key on exit.

The Integrations scenario runs the repository's Home Assistant protocol fixture on a private IPv4 interface. Chrome submits both a rejected token and a working one through Studio, then exercises resource shares and the device-control review against Server v1. The rehearsal creates an affected publication through the API and verifies that changing the policy preserves its revision. If the machine has no private IPv4 interface, only the provider scenario is skipped.

The loopback origin serves React at `/studio/` and proxies the API, display runtime and runtime WebSocket to Server v1. The development OIDC provider has its own loopback HTTPS origin and uses temporary keys. The rehearsal links the synthetic Owner through the existing account-link endpoint. Then a fresh browser profile uses the provider’s sign-in and consent screens and returns through the Server v1 callback.

The expiry case shortens the first real database-clock expiry for a single named test display to eight seconds. It waits for the link to expire, checks the runtime’s rejection, and redeems a reissued link. Normal links and that reissue retain the production lifetime of ten minutes. The retry case intercepts one link request after a real display creation. The retry reaches Server v1 and the test verifies that the original display is still the only row with that name.

Use `npm run serve:disposable --workspace @haku/studio-web` for an interactive preview. The command prints the Owner and Editor credentials for that isolated session. To run the same Chrome tests against a separately managed disposable installation, use `npm run test:e2e --workspace @haku/studio-web` with `HAKU_E2E_ORIGIN`, `HAKU_E2E_OWNER_USERNAME`, and `HAKU_E2E_OWNER_PASSWORD`. Set the equivalent `HAKU_E2E_EDITOR_*` variables for the Editor case and `HAKU_E2E_OIDC_ISSUER` for the development provider case. Use `HAKU_E2E_INSECURE_TLS=1` only when the disposable origin uses a throwaway certificate.

The test output is under `apps/studio-web/e2e/test-results/`. Run the regular Chrome suite separately to check the design baselines and Display Runtime theme isolation.

The rehearsal pairs and drives the React Display Runtime, including `react-display.e2e.ts`. To run only those display checks, use `npm run rehearse --workspace @haku/studio-web -- react-display.e2e.ts`. The rehearsal trusts its own disposable TLS certificate for Chrome service workers. The packaged build serves the same React Display Runtime.
