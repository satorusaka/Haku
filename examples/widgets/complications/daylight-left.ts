import { clock, concat, defineComplication, fmt, sun } from 'haku-sdk/widgets'

// Daylight left until sunset, and at night the wait for sunrise.
const light = [{ field: sun.rising, before: clock.now }, { field: sun.setting, after: clock.now }]

export default defineComplication({
  key: 'haku.daylight-left', release: '1.0.0', title: 'Daylight left', shape: 'inline',
  content: {
    icon: 'light_mode',
    text: fmt.when(light, fmt.until(sun.setting), fmt.until(sun.nextRising)),
    label: fmt.when(light, 'Daylight left', 'Sunrise in'),
    spoken: fmt.when(light, concat(fmt.until(sun.setting), ' of daylight left'), concat('Sunrise in ', fmt.until(sun.nextRising))),
    short: 'Daylight',
  },
})
