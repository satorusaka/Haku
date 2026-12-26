# Security

Please report a vulnerability privately, not in a public issue: open the repository’s [Security tab](https://github.com/satorusaka/Haku/security/advisories/new) and choose **Report a vulnerability**. Say which version you run, what an attacker needs, and what they get.

Fixes go into the newest release. Haku is at 0.x, so older versions get no separate fixes: upgrade to stay covered.

The [authorization and threat model](docs/proposals/server-v1/security.md) describes what Haku protects and what it leaves to you, such as the Docker host and the network your displays are on. Without an HTTPS address, that network can also [read and change what Haku sends](docs/proposals/server-v1/security.md#home-network-mode).
