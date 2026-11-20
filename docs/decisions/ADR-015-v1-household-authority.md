# ADR-015 · Owner, Editor and device authority

**Status** · Accepted on 20 November 2026

One installation has one Owner and invited Editors assigned to flat Spaces. Editors can publish within their Spaces. The Owner shares resources, installs adapters and widgets, approves exact controls, manages pairings and enables Context rules. Keep browser device, human, rule and integration principals separate. Local owner recovery remains available independently of configured OIDC. Context v1 supports navigation through a published display and obeys current Space access.

Viewer and configurable permission hierarchies add administration work for a home install. Paired displays already cover everyday viewing. Inherited integration access would make layout publication a privilege escalation path. Use typed shares and explicit grants. JWT-only authorization makes immediate revocation harder for household sessions. Use opaque persisted credentials and scoped access rules.

[Authorization and threat model](../proposals/server-v1/security.md) · [Requirements](../proposals/server-v1/requirements.md)
