# haku-sdk

Build and test extensions for [Haku](https://github.com/satorusaka/Haku) smart displays.

| Import | For |
| --- | --- |
| `haku-sdk/extension` | `defineExtension`, the default export of `haku.config.ts` |
| `haku-sdk/widgets` | Widgets |
| `haku-sdk/runtime` | Types and helpers for the module Haku runs in its sandbox |
| `haku-sdk/testing` | `startModule`, which runs that module in the same sandbox in your tests |
| `haku-sdk/sandbox` | Types of what the sandbox has, for `types` in the `tsconfig.json` beside the module |

```sh
npx haku-sdk init my-extension
```

starts a new extension, and `npx haku help` lists the commands.

The guide and the reference come with the package, in [`docs`](https://github.com/satorusaka/Haku/tree/main/apps/docs/content/extend).
Start with [Make an extension](https://github.com/satorusaka/Haku/blob/main/apps/docs/content/extend/make-an-extension.md).
