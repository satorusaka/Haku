import { concat, defineComplication, fmt, sun } from 'haku-sdk/widgets'

// Sunset (doc 29): an inline complication from the host's $sun scope, so it needs no input or grant.
export default defineComplication({
  key: 'demo.sunset', release: '1.0.0', title: 'Sunset', shape: 'inline',
  content: {
    icon: 'wb_twilight',
    text: fmt.time(sun.nextSetting),
    label: 'Sunset',
    spoken: concat('Sunset at ', fmt.time(sun.nextSetting)),
    // Shown in a small slot, or where the sun doesn't set today.
    short: 'Sunset',
  },
})
