---
title: Calendar
description: Show calendars from Google, Apple, Outlook or your own server, and its to-do lists.
---

![Up Next, Month and Week](pictures/calendar-dark.webp)

Calendar comes with Haku.

## Set it up

![Connecting a Google calendar in Studio](pictures/connect-calendar-dark.webp)

In Studio, open **Integrations**, **Add integration**, and choose **Connect** beside Calendar. Pick your service and follow its steps. To add more calendars later, open Calendar in Integrations, then **Settings**.

Haku never changes your calendars. It checks for changes about every 15 minutes, but some services update their links more slowly.

| Calendar | What to use |
| --- | --- |
| Google | The calendar's **Secret address in iCal format**. A work or school account may have it turned off. |
| Apple | Your Apple Account email and an [app-specific password](https://support.apple.com/102654), or a public calendar link. |
| Outlook | A published calendar's **ICS** link. |
| Nextcloud, Fastmail and other CalDAV servers | The server's address, your username and an app password if the server offers one. |
| Anything else | An iCal link. `webcal://` links work too. |

Studio shows the steps for each one. You can add up to 20 calendars.

A CalDAV server such as Nextcloud can also have [to-do lists](../to-do-lists.md#nextcloud-and-other-caldav-servers). They count towards the 20, and displays can tick their tasks off.

## Widgets

| Widget | Shows |
| --- | --- |
| Up Next | The next events, on one line or as a list |
| Up Next + Month, Month, Two Months | A month, with or without what is next |
| Week, 3 Days | The days side by side |
| Agenda, Day timeline, Programme | Full pages |

Each one shows the calendars you pick. To choose once for the whole home, set the default calendars in Studio under **Settings**, **Defaults**. Public holidays are there too.

Calendars from [Home Assistant](home-assistant.md) work in the same widgets.

To-do lists show in To-do, Shopping, and the To-do list full page.

## Links and passwords

- Anyone who has a private calendar link can read the calendar.
- Haku stores links and passwords encrypted, and sends a password only to the server you signed in to.
- An Apple app-specific password also opens your mail and contacts. Changing your Apple Account password cancels it.

## When a calendar stops updating

- **Password no longer works:** open Calendar in Integrations, then **Settings**, and choose **Replace password**.
- **A link no longer works:** copy it again from the calendar's service, then choose **Replace link** next to the calendar.

## Limits

- A calendar server must support Basic sign-in, and can't have a self-signed certificate.
- Outlook and Fastmail haven't been tried yet.

## Network access

The Haku server needs outbound HTTPS to your calendar's host. iCloud uses `caldav.icloud.com` and other hosts under `icloud.com`.
