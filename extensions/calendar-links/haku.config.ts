import { defineExtension } from 'haku-sdk/extension'

export default defineExtension({
  id: 'haku.calendar-links',
  title: 'Calendar',
  description: 'Google, Apple, Outlook and other calendars.',
  icon: 'calendar_month',
  repository: 'satorusaka/haku',
  version: '1.1.0',
  haku: '0.2.0',
  settings: [{
    key: 'calendars', label: 'Calendars', help: 'Haku only reads it.', type: 'addresses', maxItems: 20,
    addresses: { item: 'calendar', guides: [
      { title: 'Google', field: 'Secret address', steps: [
        'Open [Google Calendar settings](https://calendar.google.com/calendar/r/settings) on a computer',
        'Pick your calendar on the left',
        'Copy **Secret address in iCal format**',
      ] },
      { title: 'Apple', steps: [
        'Open [Apple Account](https://account.apple.com)',
        'Go to **Sign-In and Security**, **App-Specific Passwords**',
        'Generate one called Haku and copy it',
      ], account: {
        server: 'https://caldav.icloud.com', title: 'iCloud', username: 'Apple Account email', password: 'App-specific password',
        note: 'Apple lets this password open your mail and contacts too. Haku only reads calendars.',
        refused: 'Apple didn’t accept this. Use an app-specific password, not your Apple Account password.',
      }, link: { label: 'Use a public link instead', field: 'Calendar link', note: 'Anyone with this link can see the calendar.', steps: [
        'Open [iCloud Calendar](https://www.icloud.com/calendar/)',
        'Click the person icon next to your calendar',
        'Turn on **Public Calendar** and copy the link',
      ] } },
      { title: 'Outlook', field: 'ICS link', note: 'Anyone with this link can see the calendar.', steps: [
        'Open [Outlook Calendar](https://outlook.live.com/calendar/)',
        'Go to **Settings**, **Calendar**, **Shared calendars**',
        'Publish your calendar with **Can view all details** and copy the **ICS** link',
      ] },
      { title: 'Other', field: 'Calendar link or server address', note: 'Works with iCal links, Nextcloud, Fastmail and other CalDAV servers.',
        account: { note: 'Use an app password if your server offers one.' } },
    ] },
  }],
  runtime: {
    module: 'src/module.ts',
    refreshSeconds: 900,
    addresses: [{ setting: 'calendars', purpose: 'Shows your calendars' }],
    calendar: true,
  },
})
