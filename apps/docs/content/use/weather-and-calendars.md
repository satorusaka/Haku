---
title: Weather and calendars
description: Connect a calendar from Google, Apple, Outlook or your own server, and choose where the weather is for.
---

Weather and Calendar come with Haku. Add them during setup, or later in Studio under **Integrations**, **Add integration**.

## Weather

Weather comes from [Open-Meteo](https://open-meteo.com/), with no account or key. Haku sends it your household location, rounded to about 1 km. To show other cities, open Weather in Integrations and add them under **Settings**, **Other places**.

## Calendars

Haku only reads calendars. It checks for changes about every 15 minutes, but some services update their links more slowly.

| Calendar | What to use |
| --- | --- |
| Google | The calendar's **Secret address in iCal format**. A work or school account may have it turned off. |
| Apple | Your Apple Account email and an [app-specific password](https://support.apple.com/102654), or a public calendar link. |
| Outlook | A published calendar's **ICS** link. |
| Nextcloud, Fastmail and other CalDAV servers | The server's address, your username and an app password if the server offers one. |
| Anything else | An iCal link. `webcal://` links work too. |

Studio shows the steps for each one. You can add up to 20 calendars.

A CalDAV server can also have [to-do lists](to-do-lists.md#nextcloud-and-other-caldav-servers). They count towards the 20.

### Links and passwords

- Anyone who has a private calendar link can read the calendar.
- Haku stores links and passwords encrypted, and sends a password only to the server you signed in to.
- An Apple app-specific password also opens your mail and contacts. Changing your Apple Account password cancels it.

### When a calendar stops updating

- **Password no longer works:** open Calendar in Integrations, then **Settings**, and choose **Replace password**.
- **A link no longer works:** copy it again from the calendar's service, then choose **Replace link** next to the calendar.

### Limits

- A calendar server must support Basic sign-in, and can't have a self-signed certificate.
- Outlook and Fastmail haven't been tried yet.

## Network access

The Haku server needs outbound HTTPS to `api.open-meteo.com` and `geocoding-api.open-meteo.com` for weather, and to your calendar's host. iCloud uses `caldav.icloud.com` and other hosts under `icloud.com`.
