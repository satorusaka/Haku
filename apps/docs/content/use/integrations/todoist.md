---
title: Todoist
description: Show your Todoist projects as to-do lists, and tick tasks off on a display.
---

![To-do and Shopping](pictures/todoist-dark.webp)

Todoist comes with Haku.

## Set it up

![Connecting Todoist in Studio](pictures/connect-todoist-dark.webp)

1. In Todoist on the web, open **Settings**, **Integrations**, **Developer**, and copy the API token.
2. In Studio, open **Integrations**, **Add integration**, and choose **Connect** beside Todoist.
3. Paste the token. To only show tasks, turn off **Allow device control**.

The token can do anything in your Todoist account. Haku encrypts it and sends it only to Todoist.

## Widgets

- **To-do** (2×2, 4×2 to 8×2, 3×3 to 8×10): what is due today, in the next 7 days, or everything.
- **Shopping** (3×2 to 8×8): a list as pills to tap.
- **To-do list**: a full page.

Each project is a list, and a widget can show several. **All tasks** joins them, without what is assigned to someone else in a shared project.

## Good to know

- A change in Todoist shows within about 15 seconds. A tick on a display goes to Todoist at once.
- Ticking a repeating task moves it to its next date. Untick it to move it back.
- Todoist's filters can't be picked as lists.
- [To-do lists](../to-do-lists.md#what-a-list-shows) says how many tasks a list shows.

The Haku server needs outbound HTTPS to `api.todoist.com`.
