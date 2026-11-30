# Media and calendar fixture

[`adapter.mjs`](adapter.mjs) is an external adapter that speaks the [Haku adapter protocol](../../docs/proposals/server-v1/realtime.md#media-and-calendar-capabilities). It serves one media player, **Living room speaker** (`media.playback.v1`), and one calendar, **Family** (`calendar.events.v1`). Nothing changes on its own: a test or a rehearsal starts playback or adds an event, and the adapter reports the change to Haku as an observation and a `changed` event. Smart rotate ([ADR-026](../../docs/decisions/ADR-026-smart-rotate.md)) is built and rehearsed against it.

The player starts idle with three made-up tracks. It accepts `play`, `pause`, `next`, `previous` and `setVolume` from displays, and declines `pause`, `next` and `previous` while idle. While a track plays, each report carries the position and the time it was measured, so displays count forward between reports.

## In a test

```js
import { startAdapter } from '../../examples/media-calendar/adapter.mjs'

const fixture = await startAdapter({ token, providerInstanceId, port: 0, host: '127.0.0.1' })
fixture.play()
fixture.addEvent({ title: 'Dinner', inSeconds: 5, minutes: 60 })
fixture.pause()
fixture.stop()
await fixture.close()
```

Pass `now` to control the clock.

## As a service

Run it from the Haku checkout after `npm ci`, with Node 24, a bearer token and a provider UUID that stays the same across restarts.

```sh
HAKU_FIXTURE_TOKEN=<token> HAKU_FIXTURE_PROVIDER_ID=<uuid> node examples/media-calendar/adapter.mjs
```

It listens on port 8080; set `HAKU_FIXTURE_PORT` to change it. As with the [external sensor example](../external-sensor/README.md), Haku only dials cleartext `ws://` to a Docker service name listed in `HAKU_V1_PRIVATE_ADAPTER_HOSTS`. When run this way, it also accepts `PUT` requests with the same bearer token:

| Path | Effect |
| --- | --- |
| `/fixture/media/play` | Start or resume playback |
| `/fixture/media/pause` | Pause |
| `/fixture/media/stop` | Stop and clear the track |
| `/fixture/calendar/event?title=Dinner&inSeconds=5&minutes=60` | Add an event |
| `/fixture/calendar/clear` | Remove every event |
