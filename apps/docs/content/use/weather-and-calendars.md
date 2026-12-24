---
title: Weather and calendars
description: Connect a calendar from Google, Apple, Outlook or your own server, and choose where the weather is for.
---

Weather and Calendar come with Haku and need no other service, such as Home Assistant. First-time setup offers both. Later, add them in Studio under **Integrations**, **Add integration**.

## Weather

Weather comes from [Open-Meteo](https://open-meteo.com/). It needs no account or key, only your household location. Haku rounds the location to about 1 km before sending it. To show other cities, open Weather in Integrations and add them under **Settings**, **Other places**.

## Calendars

Haku only reads calendars. It checks for changes about every 15 minutes, and some services take longer to update their links.

| Calendar | What to use |
| --- | --- |
| Google | The calendar's **Secret address in iCal format**. A work or school account may have it turned off. |
| Apple | Your Apple Account email and an [app-specific password](https://support.apple.com/102654), or a public calendar link. |
| Outlook | A published calendar's **ICS** link. |
| Nextcloud, Fastmail and other CalDAV servers | The server's address, your username and an app password if the server offers one. |
| Anything else | An iCal link. `webcal://` links work too. |

Studio shows the steps for each one. After you sign in to a server, you choose which of its calendars Haku shows. Up to 20 calendars can be added.

### Links and passwords

- A private calendar link works like a password: anyone who has it can read the calendar. Haku stores links and passwords encrypted and never shows them again.
- Haku reads the calendars itself. Extension code never receives a calendar's password, and Haku sends it only to the server you signed in to.
- An Apple app-specific password also opens your mail and contacts, although Haku only reads calendars. Changing your Apple Account password cancels it.

### When a calendar stops updating

- **Password no longer works:** open Calendar in Integrations, then **Settings**, and choose **Replace password**. Your calendars stay as they are. Haku waits 15 minutes before trying a refused password again.
- **A link no longer works:** copy it again from the calendar's service, then choose **Replace link** next to the calendar.

### Limits

- The server must accept a username and password (Basic sign-in). Digest-only servers don't work.
- A calendar server with a self-signed certificate can't be signed in to yet.
- Haku has been tried with real Google and iCloud calendars. Outlook, Nextcloud and Fastmail haven't been tried yet.

## Network access

The Haku server needs outbound HTTPS to `api.open-meteo.com` and `geocoding-api.open-meteo.com` for weather, and to your calendar's host. iCloud uses `caldav.icloud.com` and other hosts under `icloud.com`.
