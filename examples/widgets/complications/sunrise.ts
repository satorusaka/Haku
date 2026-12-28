import { concat, defineComplication, fmt, sun } from 'haku-sdk/widgets'

// Sunrise: the next one, from the household’s location.
export default defineComplication({
  key: 'haku.sunrise', release: '1.0.0', title: 'Sunrise', shape: 'inline',
  content: {
    icon: 'sunny', text: fmt.time(sun.nextRising), label: 'Sunrise',
    spoken: concat('Sunrise at ', fmt.time(sun.nextRising)), short: 'Sunrise',
  },
})
