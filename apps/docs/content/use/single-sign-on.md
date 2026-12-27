---
title: Single sign-on
description: Sign in to Studio with your OpenID Connect provider.
---

Haku works with any OpenID Connect provider that supports a client secret. It needs Haku's [HTTPS address](reverse-proxy.md). Your password keeps working too.

1. Add an application at the provider with this redirect address:

   ```text
   https://<your Haku address>/api/v1/auth/oidc/callback
   ```

2. Save its client secret as one line in `secrets/oidc-client-secret`, and make the file readable by all.
3. Add the issuer and client ID to `.env`.

   ```sh
   HAKU_OIDC_ISSUER=https://id.example.com
   HAKU_OIDC_CLIENT_ID=haku
   ```

4. Add this to `compose.override.yaml`.

   ```yaml
   services:
     haku:
       environment:
         HAKU_OIDC_ISSUER: ${HAKU_OIDC_ISSUER:?Set the OIDC issuer}
         HAKU_OIDC_CLIENT_ID: ${HAKU_OIDC_CLIENT_ID:?Set the OIDC client ID}
         HAKU_OIDC_CLIENT_SECRET_FILE: /run/secrets/oidc_client_secret
       secrets: [oidc_client_secret]

   secrets:
     oidc_client_secret:
       file: ./secrets/oidc-client-secret
   ```

5. Start Haku again with `docker compose up -d --wait`.
6. Sign in to Studio with your password once, and link your identity there.
