import assert from 'node:assert/strict'
import { test } from 'node:test'
import { convertReport, sourceArgs } from '../src/v1/modules/runtime/units.ts'

// Household Units (ADR-040): temperatures convert on the way to displays and back on the way to the device.

test('Automatic and same-unit reports pass through unchanged', () => {
  const report = { unit: '°C', temperature: 24, hourly: [] }
  assert.equal(convertReport('weather.forecast.v1', report, 'auto'), report)
  assert.equal(convertReport('weather.forecast.v1', report, 'metric'), report)
  assert.equal(convertReport('sensor.number.v1', { value: 40, unit: '%' }, 'imperial').value, 40)
  assert.equal(convertReport('media.playback.v1', { unit: '°C' }, 'imperial').unit, '°C')
})

test('a forecast converts every temperature', () => {
  const report = {
    unit: '°C', temperature: 24, high: 31, low: 25.5, humidity: 80, condition: 'sunny',
    hourly: [{ time: 't', temperature: 0, precipitation: 20 }], today: [{ time: 't', temperature: 10 }], daily: [{ time: 't', high: 30, low: null }],
  }
  assert.deepEqual(convertReport('weather.forecast.v1', report, 'imperial'), {
    unit: '°F', temperature: 75.2, high: 87.8, low: 77.9, humidity: 80, condition: 'sunny',
    hourly: [{ time: 't', temperature: 32, precipitation: 20 }], today: [{ time: 't', temperature: 50 }], daily: [{ time: 't', high: 86, low: null }],
  })
  assert.equal(convertReport('weather.forecast.v1', { unit: '°F', temperature: 212, hourly: [] }, 'metric').temperature, 100)
  // Feels-like is a temperature too (HAK-457).
  assert.equal(convertReport('weather.forecast.v1', { unit: '°C', feelsLike: 30, hourly: [] }, 'imperial').feelsLike, 86)
})

test('a climate unit gets a whole-degree °F range inside the device one, and a °C one in halves', () => {
  const celsius = { isOn: true, unit: '°C', current: 22.4, target: 22, min: 16, max: 30, step: 0.5 }
  assert.deepEqual(convertReport('climate.control.v1', celsius, 'imperial'),
    { isOn: true, unit: '°F', current: 72.3, target: 72, min: 61, max: 86, step: 1 })
  const fahrenheit = { isOn: true, unit: '°F', current: 70, target: 71, min: 45, max: 95, step: 1 }
  assert.deepEqual(convertReport('climate.control.v1', fahrenheit, 'metric'),
    { isOn: true, unit: '°C', current: 21.1, target: 21.5, min: 7.5, max: 35, step: 0.5 })
  assert.deepEqual(convertReport('control.number.v1', { value: 22, min: 16, max: 30, step: 0.5, unit: '°C' }, 'imperial'),
    { value: 72, min: 61, max: 86, step: 1, unit: '°F' })
})

test('a target sent in the household unit reaches the device on its own step', () => {
  const celsius = { unit: '°C', target: 22, min: 16, max: 30, step: 0.5 }
  assert.deepEqual(sourceArgs('climate.control.v1', 'setTarget', { target: 73 }, celsius, 'imperial'), { target: 23 })
  assert.deepEqual(sourceArgs('climate.control.v1', 'setTarget', { target: 74 }, celsius, 'imperial'), { target: 23.5 })
  // Clamped to the device's range.
  assert.deepEqual(sourceArgs('climate.control.v1', 'setTarget', { target: 61 }, celsius, 'imperial'), { target: 16 })
  assert.deepEqual(sourceArgs('control.number.v1', 'setValue', { value: 72 }, { ...celsius, value: 22 }, 'imperial'), { value: 22 })
  const fahrenheit = { unit: '°F', target: 71, min: 45, max: 95, step: 1 }
  assert.deepEqual(sourceArgs('climate.control.v1', 'setTarget', { target: 21.5 }, fahrenheit, 'metric'), { target: 71 })
  // Other actions, Automatic and matching units are left alone.
  assert.deepEqual(sourceArgs('climate.control.v1', 'setMode', { mode: 'cool' }, celsius, 'imperial'), { mode: 'cool' })
  assert.deepEqual(sourceArgs('climate.control.v1', 'setTarget', { target: 22 }, celsius, 'auto'), { target: 22 })
  assert.deepEqual(sourceArgs('climate.control.v1', 'setTarget', { target: 22 }, celsius, 'metric'), { target: 22 })
})
