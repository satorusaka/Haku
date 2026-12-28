# ADR-043 · Plain HTTP on a home network

**Status** · Accepted by the project owner on 27 December 2026 ([HAK-683](https://linear.app/haku-displays/issue/HAK-683)). Amends [ADR-010](ADR-010-mvp-platform.md).

## Context

ADR-010 serves Haku at one trusted HTTPS address through the owner's reverse proxy. That needs a domain or a certificate that every screen trusts, and a proxy, before the first page can be seen. It is the hardest part of installing Haku, and other home apps such as Home Assistant and Jellyfin start without it.

Browsers reserve one thing Haku uses for HTTPS and `localhost`: the service worker that reopens a display's pages after a restart while the server is away. The other obstacles are Haku's own checks, or browser features with a replacement.

## Decision

`HAKU_ORIGIN` decides how Haku runs.

| `HAKU_ORIGIN` | What Haku does |
| --- | --- |
| An `https://` address | Everything in ADR-010, unchanged. |
| Empty or not set | **Home network mode**: plain HTTP, on private addresses only. |
| An `http://` address | Haku refuses to start and says to leave the setting empty. |

No second setting turns the mode on. Installing without editing a file is the point of it, and a required line would bring that back.

### Rules in home network mode

- **Private addresses only.** Haku answers when the address in the browser is a private, link-local, loopback or carrier-grade NAT (`100.64.0.0/10`, which Tailscale uses) IP address, `localhost`, a one-word name such as `nas`, or a name ending in `.local`, `.lan`, `.home.arpa` or `.internal`. Any other address gets a page that says to set `HAKU_ORIGIN`. A public website therefore can't point its own name at Haku to get past the browser's same-origin rule.
- **Private callers only.** Haku also refuses a request that comes from a public IP address, whatever address it claims to be for. This is a second barrier, not a firewall: Docker Desktop, rootless Docker and Docker's IPv6 forwarding can hide the caller's real address.
- **No HTTPS proxy in front without an address.** A request that a proxy marks as HTTPS gets the same page, because sign-in would otherwise fail without a reason.
- **The address comes from each request.** Saves and both live connections need an `Origin` equal to the address the request was sent to. A new IP address from the router doesn't break Haku.
- **Its own cookies.** The session and display cookies have other names and no `Secure` attribute. An HTTPS server never reads them, and HTTPS cookies don't change.
- **No single sign-on.** Haku refuses to start with OIDC settings and says why.
- **Extensions can't reach Haku** at any address it was opened at since it started.
- **The port opens to the network only in this mode.** With `HAKU_ORIGIN` set, Compose keeps publishing it on `127.0.0.1`. This needs Docker Compose 2.8 or newer: some older versions would misread the setting and open the port, so `compose.yaml` has a line that stops them.
- **Studio says so.** The account step, About and each display name what this kind of install can't do.

## What it doesn't protect

This mode trusts the home network. Someone already on it could:

- read the password as it is typed at sign-in, and any key typed into an integration
- copy a session or display cookie and act as that person or screen, including controlling devices
- change a page on its way to a screen

Cookies are shared by every port on one address, so another app at `192.168.1.20:8080` receives Haku's cookie when the same browser opens it.

A server with a public address and an open port stays a risk, because a caller can claim any address and the check on callers can be blind. The docs say to set `HAKU_ORIGIN` before the first start there, and never to forward this port.

These protections stay: another website can't send commands to Haku, a new server can't be claimed without the setup code from its log, saved keys are encrypted, and extensions stay in their sandbox.

## Alternatives and consequences

- **A line that turns the mode on** would protect someone who forgets `HAKU_ORIGIN` on a public server. It costs every home user a file to edit.
- **A bundled proxy** needs a domain, and usually a DNS plugin that Haku would have to build and update.
- **A certificate Haku makes** has to be installed on every screen. Without that, browsers show a warning and still refuse the service worker.

A display can't reopen its pages after a restart while the server is away, except on the server itself at `localhost`. A page that is already open keeps showing.

Moving to HTTPS later keeps all data. People sign in again and each screen is added again, onto the display it had. A cookie copied before the move belongs to a session that is still in the database, so the guide for moving says that everyone changes their password, which ends all of their sessions, and adding a screen again replaces its old pairing.

The [threat model](../proposals/server-v1/security.md#home-network-mode) and [security model](../architecture/security-model.md) describe the mode for people who work on Haku.
