---
title: To-do lists
description: Show your to-do lists from Todoist, Home Assistant, Apple Reminders and Nextcloud, and tick tasks off on a display.
---

Connect a service in Studio under **Integrations**, then pick its lists on a to-do widget.

## Todoist

Each project is a list, and **All tasks** joins them. [Todoist](integrations/todoist.md) has the steps.

## Home Assistant

Haku shows every to-do list in Home Assistant, such as its shopping list, Local to-do, Google Tasks and Microsoft To Do.

A change in Home Assistant shows on the display at once. A tick on the display goes back to Home Assistant, and from there to the service the list comes from.

## Apple Reminders

Apple has no way for a server to read Reminders, so your iPhone or iPad passes them on. The Home Assistant app keeps a Reminders list and a Home Assistant list the same, both ways.

1. In Home Assistant, add a **Local to-do** list for each Reminders list you want to show.
2. In the Home Assistant app on your iPhone or iPad, open **Settings**, **Companion app**, **Reminders Sync**, and allow full access to Reminders.
3. Choose **Add**, pick the Reminders list and its Home Assistant list, and save. Do this for each list.
4. Under **While the app is closed**, set **Ask iOS to sync every** to 15 minutes. It is off at first.
5. In Studio, pick the Home Assistant list on your widget.

iOS decides when the app really syncs in the background, so a new reminder can take longer to show. It needs **Background App Refresh** turned on for Home Assistant. Repeats, priorities, tags and subtasks don't come across.

Reminders Sync is new in the Home Assistant app and may change. Haku hasn't been tried with it yet.

## Nextcloud and other CalDAV servers

Haku reads task lists from the server itself, without Home Assistant. Nextcloud Tasks and Radicale work.

1. In Studio, open **Integrations**, **Add integration**, and connect **[Calendar](integrations/calendar.md)**. If you have it already, open it and add a calendar under **Settings**.
2. Choose **Other**, enter the server's address, and sign in. Use an app password if the server offers one.
3. Pick your lists under **To-do lists**.

![Choosing a server's to-do lists in Studio](pictures/caldav-lists-dark.webp)

A change on the server shows within about a minute, and a tick on the display is saved at once.

- Ticking a repeating task moves it to its next date.
- If you connected Calendar before this version, open it and turn on **Allow from displays** under **Settings** to tick tasks.
- iCloud isn't one of these servers for Reminders. Use the steps above.

## What a list shows

- Up to 80 tasks: those due first, then the rest. Finished tasks stay for a week, up to 20 of them.
- A task's name and when it is due.
- To leave to-do lists out, open Home Assistant in Integrations and turn off **To-do lists** under **Settings**.
- To stop displays from ticking tasks, open the integration and turn off **Allow from displays** under **Settings**.
