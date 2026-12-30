---
title: Single sign-on
description: Sign in to Studio with your OpenID Connect provider.
---

Haku works with any OpenID Connect provider that supports a client secret. It needs Haku's [HTTPS address](reverse-proxy.md). Your password keeps working too, unless you [turn passwords off](#turn-off-passwords).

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
6. Sign in to Studio with your password once, and link your identity in **Account settings**.

## Turn off passwords

With `HAKU_OIDC_ONLY`, Studio goes straight to your provider and Haku refuses passwords.

1. Have each Editor link their identity in **Account settings** too. **People** shows who has. Someone who isn't linked can't sign in.
2. Add the setting to `.env`.

   ```sh
   HAKU_OIDC_ONLY=true
   ```

3. Add it to `compose.override.yaml`, below the other `HAKU_OIDC` lines.

   ```yaml
         HAKU_OIDC_ONLY: ${HAKU_OIDC_ONLY:-false}
   ```

4. Start Haku again with `docker compose up -d --wait`.

It takes effect once the Owner has linked their identity. New Editors still choose a username and password when they join, then go to the provider to link.

After you sign out, Studio waits for you to choose **Continue with OpenID Connect**.

If your provider stops working, set `HAKU_OIDC_ONLY=false` and start Haku again. Your Haku password works as before.
