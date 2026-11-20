# ADR-014 · V1 modular server and deployment

**Status** · Accepted on 20 November 2026

Keep Node.js LTS, TypeScript, Fastify, PostgreSQL and Compose. Use a modular monolith with explicit application services, SQL ownership and a single process responsible for durable local work and realtime. Keep `pg` with short transactions and PostgreSQL constraints. Ship one image with matching reference clients, an explicit migration command and a documented fresh-install cutover from preview. Gate v1 release on the workload and recovery evidence in the proposal.

Go or Rust could be sound choices for an independent server. TypeScript already shares validation and contracts with the two reference clients. Current operational and capacity gaps have no demonstrated language bottleneck. Express would require additional schema, lifecycle and transport conventions. SQLite could remove a service. PostgreSQL already supports the release model and gives explicit concurrency, transactional migrations and operator backup tooling. Separate services, Redis and an external broker add cross-process coordination early. Revisit them if the documented household workload exposes a specific limit. Use short locked transitions around writes and no automatic replay of uncertain provider side effects.

[Architecture and data](../proposals/server-v1/architecture.md) · [Deployment envelope](../proposals/server-v1/requirements.md)
