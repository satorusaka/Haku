---
title: Commands
description: Everything the haku command does.
---

Run a command as `npx haku <command>` in the folder with `haku.config.ts`, or give the folder after it.

| Command | |
| --- | --- |
| [`haku init`](#haku-init) | Starts a new extension |
| [`haku check`](#haku-check) | Says what is wrong with it |
| [`haku preview`](#haku-preview) | Shows the widgets and complications in a browser |
| [`haku dev`](#haku-dev) | Runs the module, or sends each save to your Haku |
| [`haku pack`](#haku-pack) | Writes one file to try on your Haku |
| [`haku build`](#haku-build) | Writes the release |
| [`haku verify`](#haku-verify) | Checks the release before you publish it |

`haku help` lists them, and `haku --version` prints the SDK's version.

## haku init

```sh
npx haku-sdk init haku-bus-times --name "Bus times" --repository example/haku-bus-times
```

Writes a small extension that works into a new folder. It asks for what you leave out.

| Option | |
| --- | --- |
| `--name` | Its name in Studio |
| `--repository` | Where it will live on GitHub |

## haku check

Checks `haku.config.ts`, the widgets, the complications, the capabilities and the module, and writes nothing.

## haku preview

Draws every widget in a browser with its [preview data](../widgets/preview-data.md), at each size, and follows your edits. A complication shows its text, its short and spoken forms, and its longest text.

| Option | |
| --- | --- |
| `--port` | 5181 unless you say |

## haku dev

```sh
npx haku dev --settings settings.json --household 1.29,103.85,Asia/Singapore
```

Runs the module in Haku's sandbox against the real service. It prints what the module lists and reports, what Haku would refuse, blocked requests and the log.

| Option | |
| --- | --- |
| `--settings` | A JSON file with what an Owner would enter |
| `--household` | The home, as latitude, longitude and time zone |
| `--refreshes` | How many times to refresh. 1 unless you say |
| `--key` | Only this resource. Repeat it for more |
| `--search` | Searches a setting: `--search stops:orchard`, or `--search 'flights:{"number":"SQ322","date":"2027-01-08"}'` for one with `fields`. Name one of several `forms` and a field with a search by their keys: `flights.route.to:osaka` |
| `--history` | Asks for history, as kind, window, resolution and most items: `--history sample:6h:raw:72` |
| `--calendar` | Asks for events between two dates: `--calendar 2026-12-01:2027-01-01` |
| `--report` | Asks for the report a widget's settings call for: `--report 'demo.books.v1:{"sort":"added"}'` |
| `--photos` | Opens a path of a photo source, or `''` for the top |
| `--check` | Asks the module what each saved link is, and what answers at each address |

### On your own Haku

```sh
npx haku dev --server https://haku.local
```

| Option | |
| --- | --- |
| `--server` | The address you open Studio at. Sends each save there, and takes no other options |

[Try it on your own Haku](../make-an-extension.md#7-try-it-on-your-own-haku) has the steps.

## haku pack

Builds the extension into one file, such as `air-quality-1.0.0.haku`, to upload in Studio.

## haku build

Writes `haku-extension.json` and `release/`. Commit both.

## haku verify

Checks that the built files match your source, that the module starts in the sandbox, and that every widget fits at every size. It needs Google Chrome or Chromium. Set `HAKU_FIT_BROWSER` to its path if it isn't found.
