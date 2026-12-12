// Sample weather.forecast.v1 data for the weather widgets' Studio previews. Times count from when the module loads, so
// the hours and the days ahead are always ahead in the preview.
const start = new Date()
start.setMinutes(0, 0, 0)
const hourAt = (offset: number) => new Date(start.getTime() + offset * 3600_000).toISOString()
const dayAt = (offset: number) => {
  const day = new Date(start)
  day.setDate(day.getDate() + offset)
  day.setHours(12)
  return day.toISOString()
}

export const weatherPreview = {
  inputs: {
    weather: {
      location: 'Singapore', condition: 'partly-cloudy', temperature: 26, unit: '°C', high: 32, low: 25, humidity: 78, rainAt: hourAt(5),
      hourly: [['partly-cloudy', 27, 10], ['cloudy', 28, 20], ['partly-cloudy', 29, 20], ['partly-cloudy', 30, 30], ['rainy', 31, 60], ['rainy', 30, 70]]
        .map(([condition, temperature, precipitation], index) => ({ time: hourAt(index + 1), condition, temperature, precipitation })),
      daily: [
        ['partly-cloudy', 32, 25, 30], ['rainy', 32, 26, 80], ['rainy', 31, 25, 70], ['lightning-rainy', 30, 24, 90], ['cloudy', 31, 25, 40],
        ['sunny', 33, 26, 10], ['partly-cloudy', 32, 25, 20], ['rainy', 31, 25, 60], ['partly-cloudy', 32, 26, 20], ['sunny', 33, 26, 10],
      ].map(([condition, high, low, precipitation], index) => ({ time: dayAt(index), condition, high, low, precipitation })),
    },
  },
}
