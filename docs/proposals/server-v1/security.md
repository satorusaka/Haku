# Authorization and threat model

## Actors and permissions

Every application operation takes an explicit actor. Human sessions resolve a current user and membership. Pairings resolve one live device session and display. A rule run resolves its current Space-scoped creation record and enabled version. An external adapter connection resolves one integration instance. Owner authority comes from the installation row. Editors can hold membership in multiple Spaces and can see the installation name and their own account metadata. These actors use distinct credentials and cannot impersonate one another.

| Operation | Owner | Editor | Paired browser | Adapter / job |
| --- | --- | --- | --- | --- |
| Manage accounts, membership, recovery, Space and displays | All | Own session and assigned Space reads | Own pairing only | — |
| Read or edit drafts, preview and publish | All | Assigned Space and shared resources | — | — |
| Create pair link, replace or revoke device access | All | — | Redeem one-time link, read own session | — |
| Read published state | All | Assigned Space | Active revision of own display, authorized widget projection only | Rule target lookup |
| Install and configure integration or widgets | All | Read usable definitions and resource metadata | Definitions in active published snapshot | Adapter reports for its connection only |
| Share resources and change device control grants | All | — | — | — |
| Invoke a device action | Through a paired display | Through a paired display | Exact active display/instance/resource/action grant, matching published revision and fresh state | Dispatch accepted commands through authorized adapter only |
| Manage and enable Context rules | All | — | Apply eligible revision-bound navigation, report manual navigation | Evaluate one enabled rule version for its configured display |
| View privileged diagnostics and audit | All | — | — | Restricted internal diagnostics |

Lists and lookups apply the same scope. Unknown and undiscoverable resources use 404. Return 403 where a visible resource exists and the operation is forbidden. Keep page publication distinct from approving device controls. Publishing or copying bindings cannot widen any grant. A grant applies to its action schema and meaning. A changed action identity or contract revokes or disables the grant before exposing the new control. A share removed from a Space suppresses affected state, commands and rule execution on subsequent operations. Replace or revoke a pairing to terminate previously issued credentials. A browser that stays offline can retain data it already received.

Sharing the same live resource again while its share is active preserves the share ID. Revoking a share and later sharing that resource creates a fresh share ID. Control authorization must check the current share ID so a recreated share cannot restore an earlier approval. A Space can still see a retired shared resource as retired, including when the provider key returns under a different resource ID.

An Owner can page through consequential changes at `GET /api/v1/owner/audit`. Audit records commit alongside the affected change for identity and recovery, Space membership and sharing, display publication, pairing, controls, integration credentials, widget versions and Context settings. Records contain the actor and target IDs, a fixed operation and result, time, and a correlation ID. Command outcomes and rule runs use their existing dedicated histories. Audit pages cover up to 30 days and the most recent 50,000 sequence positions. The server removes expired rows in bounded batches. Request bodies, credentials, provider payloads and display content are excluded.

## Identity and secret lifecycle

- Bootstrap, invitation and pairing codes are high-entropy, hashed at rest, short-lived and consumed atomically. Use exact-origin browser checks for state-changing requests and socket upgrades. Use separate host-only Secure HttpOnly cookies for human and device credentials, SameSite=Lax, no wildcard CORS, and explicit browser origin checks. OIDC uses an existing local account link, authorization code with PKCE, state and nonce. The callback checks configured issuer, token audience and subject. The link is bound to a fresh local authentication and callback attempt. Retry and timeout behavior is bounded.
- Store local passwords with versioned, salted Argon2id, starting at OWASP's minimum config of 19 MiB, two iterations and one lane, then benchmark on the reference host. Bound password input and parallel password verification, use account- and client-scoped rate limits, bound counters, and avoid account enumeration. Use 256-bit random opaque tokens with persisted digests. Initial limits are a 12-hour idle and 7-day absolute human session lifetime, 24-hour invitations and 10-minute setup and pairing links. Pairings are durable until disabled or replaced. Host-side recovery requires host access and revokes all Owner sessions. The Owner account retains a local fallback. [OWASP password storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) · [OWASP sessions](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html)
- Encrypt integration credentials with a versioned AEAD envelope and scope associated data to integration ID and purpose. Mount the primary key separately. Keep provider secrets inside their trusted built-in adapter or outside Haku in the external adapter's own configuration. Reject insecure public adapter or identity provider endpoints. Allow explicit LAN targets, guard redirects and repeat destination checks as appropriate for the route. Keep media and widgets on typed resource and asset boundaries.

## Threats and verification

| Threat | Mitigation and release evidence |
| --- | --- |
| Cross-Space disclosure or spoofed device | Query scope and application policy at each context. Test direct ID access, lists, snapshots, socket upgrades, binding swaps, revoked shares and reused credentials. |
| CSRF, session fixation, brute force and OIDC callback substitution | Exact origin, secure cookies, token rotation, atomic redemption, strict issuer and state, rate limits and invalidation. Test browser origin, malformed callbacks, token reuse and parallel grants. |
| Stale or duplicated commands | Match revision and action contract, durable command IDs, per-resource admission, policy recheck at dispatch, explicit unknown outcome. Test simultaneous publish/revoke and crash at every dispatch transition. |
| Adapter misuse or untrusted widget content | Fixed protocol and separate credentials, least-privilege credentials at providers, no app DB or Docker socket access for external adapters. Bound per-message bytes, depth, schema, rates and queue limits. A widget document uses trusted rendering primitives and typed bindings. Test invalid manifests, malicious strings, unexpected capabilities, cross-connection IDs and unapproved control. |
| Secrets escaping via logs or export | Explicit projections, redaction, fixed diagnostic fields, encrypted backups and distinct backup/key handling. Verify with sentinel secrets across error paths and exported files. |
| Host or operator compromise | Deployment assumes control of host, reverse proxy and adapter images. Document recovery isolation, rotate exposed secrets, and keep the app and proxy updated. An adapter can use any provider privileges its operator gives it. |
| Operational exhaustion | Admission limits, connection idle rules, input and upload limits, bounded socket coalescing, retry with jitter, and cleanup. Verify slow clients, provider storms and recovery while unrelated displays stay healthy. |

The PostgreSQL route check derives each public operation and its policy from the OpenAPI inventory. It verifies the active route set, wrong actor and Origin denials, and the Problem Details status. The runtime test uses a WebSocket client to verify actor and Origin denials, the subprotocol response and paired revision isolation. The Compose rehearsal checks disposable credentials against both Docker logs and the restored SQL data. The ten-minute installation code is intentionally visible in the local app startup log until the operator creates the Owner account. Treat access to those logs as host-level access.

Residual risks include a failed disk between backups, provider-specific reliability, operator-installed adapter code, indefinite offline retention of previously received values unless the browser is cleared, and uncertainty after an external side effect. The release review must track those limitations and evaluate new findings. [OWASP WebSocket security](https://cheatsheetseries.owasp.org/cheatsheets/WebSocket_Security_Cheat_Sheet.html)
