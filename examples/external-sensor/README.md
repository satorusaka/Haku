# Example external sensor adapter

This standalone Node service reports a simulated temperature on the [Haku v1 adapter protocol](../../docs/proposals/server-v1/realtime.md#external-adapters). It needs a stable provider UUID and a bearer token. The sample reports numbers and has no device actions.

Build the image from this directory with `docker build -t haku-example-sensor .`. Run it on a dedicated internal Docker network shared with the Haku server. Pass `HAKU_SAMPLE_TOKEN` and `HAKU_SAMPLE_PROVIDER_ID` through the adapter's environment. Keep the UUID across restarts and changes to the bearer token. The adapter listens on port 8080 inside that network.

Set `HAKU_V1_PRIVATE_ADAPTER_HOSTS` on Haku to the adapter's Docker hostname. The Owner can test and enroll `ws://<hostname>:8080/adapter` as an external integration using its bearer token. The catalog should contain **Example temperature**. For an adapter reached outside the dedicated network, use a trusted TLS endpoint for `wss://`.

The [Compose check](../../deploy/check-compose.sh) exercises this image on an isolated network and verifies its catalog after the adapter restarts.
