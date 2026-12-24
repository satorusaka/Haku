---
title: Build extensions
description: What an extension can do, and where to read more.
---

An extension adds widgets to Haku, and can connect a new service. You write it in TypeScript with [`haku-sdk`](https://www.npmjs.com/package/haku-sdk), in your own GitHub repository, and people install it from Studio.

- **A widget** describes its layout, and Haku draws it in the display's theme and size.
- **A module** is optional code that reads a service. Haku runs it in a sandbox, and it reaches only the hosts it names.

[Make an extension](make-an-extension.md) goes from an empty folder to a published one.

## Read more on GitHub

These pages are for people who work on Haku too, so parts of them go further than you need.

| Page | For |
| --- | --- |
| [Widgets](../../../../docs/sdk/widgets/README.md) | Everything a layout can hold |
| [Widget examples](../../../../examples/widgets/README.md) | Widgets to borrow from |
| [Runtime modules](../../../../docs/sdk/runtime-modules.md) | Secrets, devices on the home network, sockets, storage, actions and history |
| [Extension releases](../../../../docs/sdk/extensions.md) | What Haku reads from your repository, versions and updates |
| [Developer tools](../../../../docs/sdk/developer-tooling.md) | The `haku` commands |
