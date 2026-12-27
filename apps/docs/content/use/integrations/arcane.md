---
title: Arcane
description: Show your Docker containers and stacks, and update them.
---

![Available updates, Docker overview, Stacks and Container](pictures/arcane-dark.webp)

Needs Arcane 3 or later.

## Set it up

1. In Arcane, open **API keys** and add a key with these permissions: `environments:list`, `containers:list`, `containers:read`, `projects:list` and `image-updates:list`. To update containers from a display, add `image-updates:apply`.
2. In Studio, open **Extensions**, **Discover**, and install Arcane. Then open **Integrations**, **Add integration**, and choose **Connect** beside it. Enter Arcane's address and the key.

## Widgets

- **Available updates** (2×1, 2×2, 4×2, 4×3, 4×4): which containers have an update. A new major version is amber. "New image" means the same tag has a newer image.
- **Container** (2×1, 2×2, 4×2): one container's status, CPU and memory.
- **Stacks** (2×2, 4×2, 4×3, 4×4): how many of each stack's services run, those with trouble first.
- **Docker overview** (4×2, 4×3 to 6×8): containers running, stopped and unhealthy. The taller sizes add those using the most memory.

All but Container can show up to eight servers as one.

## Update containers from a display

Turn on **Allow updates** in the settings of Available updates, at 4×2 or larger. Each row gets an **Update** button that acts on a second tap. If an update fails, Arcane's activity says why.

## Good to know

- How often Arcane looks for updates is set in Arcane.
- A container pinned to an exact version may show no update.
- Containers hidden in Arcane are left out.
