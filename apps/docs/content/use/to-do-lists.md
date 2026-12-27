---
title: To-do lists
description: Show your to-do lists from Todoist, Home Assistant and Apple Reminders, and tick tasks off on a display.
---

Connect a service in Studio under **Integrations**, then pick its lists on a to-do widget.

## Todoist

1. In Todoist on the web, open **Settings**, **Integrations**, **Developer**, and copy the API token.
2. In Studio, open **Integrations**, **Add integration**, choose **Connect** beside Todoist, and paste the token.

Each project is a list. **All tasks** joins them, without what is assigned to someone else in a shared project.

- A change in Todoist shows on the display within about 15 seconds.
- Ticking a repeating task moves it to its next date, as in Todoist. Untick it to move it back.
- The token can do anything in your Todoist account. Haku encrypts it and sends it only to Todoist.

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

## What a list shows

- Up to 80 tasks: those due first, then the rest. Finished tasks stay for a week, up to 20 of them.
- A task's name and when it is due.
- To leave to-do lists out, open Home Assistant in Integrations and turn off **To-do lists** under **Settings**.
- To stop displays from ticking tasks, turn off **Allow device control** for the integration.
