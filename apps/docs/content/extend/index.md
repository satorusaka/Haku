---
title: Build extensions
description: What an extension can do, and where to start.
---

An extension adds widgets to Haku, and can connect a new service. You write it in TypeScript with [`haku-sdk`](https://www.npmjs.com/package/haku-sdk), in your own GitHub repository, and people install it from Studio.

- **A widget** describes its layout, and Haku draws it in the display's theme and size.
- **A module** is optional code that reads a service. Haku runs it in a sandbox, and it reaches only the hosts it names.

```sh
npx haku-sdk init haku-air-quality
```

[Make an extension](make-an-extension.md) goes from there to a published one.

These pages also come with the package, in `node_modules/haku-sdk/docs`. `init` writes an `AGENTS.md` that points coding agents at them.

## Find your way

| To | Read |
| --- | --- |
| Lay out a widget | [Widgets](widgets/index.md), then [Layout](widgets/layout.md) |
| Show a list, a chart or a drawing | [Lists](widgets/lists.md), [Charts](widgets/charts.md), [Drawing](widgets/drawing.md) |
| Add buttons, sliders and switches | [Controls](widgets/controls.md) |
| Fill the whole screen | [Full pages and covers](widgets/full-page.md) |
| Read a service | [Modules](modules/index.md), then [Requests](modules/requests.md) |
| Ask for an API key or a sign-in | [Sign-in](modules/sign-in.md) |
| Test it | [Test your module](modules/testing.md) |
| Publish it | [Publish and update](releases.md), then [list it in the community catalog](community-catalog.md) |
| Look something up | [Widget reference](reference/widgets.md), [Module API](reference/modules.md), [Capabilities](reference/capabilities.md), [Commands](reference/commands.md) |

## Extensions to learn from

| | |
| --- | --- |
| [Air quality](../../../../examples/air-quality) | The one the guide builds |
| [Sample metrics](https://github.com/satorusaka/haku-sample-metrics) | Charts and controls on made-up data |
| [Singapore buses](https://github.com/satorusaka/haku-sg-bus-arrivals) | An API key, a list to search, and widgets at many sizes |
| [Haku's own widgets](../../../../examples/widgets/README.md) | Every built-in widget's source |
