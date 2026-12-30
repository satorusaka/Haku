---
title: Weather
description: Show the forecast for your home and other cities.
---

![Forecast, Today, Now and Daily forecast](pictures/weather-dark.webp)

Weather comes with Haku. It uses [Open-Meteo](https://open-meteo.com/), with no account or key.

## Set it up

1. In Studio, open **Settings**, **Location**, and set where your home is.
2. Open **Integrations**, **Add integration**, and choose **Connect** beside Weather.

To show other cities, open Weather in Integrations and add up to 10 under **Settings**, **Other places**. Then pick a city on the widget.

## Widgets

| Widget | Shows |
| --- | --- |
| Now | The weather now |
| Today | The whole day's temperature as a curve |
| Hourly forecast, Daily forecast | The hours or days ahead |
| Forecast | Now, the hours and the days together |
| Weather 1, 2 and 3 | Full pages |
| Outside temperature | A small reading for a full page, such as beside a clock |

Weather from [Home Assistant](home-assistant.md) works in the same widgets. It only looks ahead, so Today shows the next 12 hours.

## Good to know

- Haku reads the forecast every 15 minutes.
- It sends Open-Meteo your location, rounded to about 1 km.
- The Haku server needs outbound HTTPS to `api.open-meteo.com` and `geocoding-api.open-meteo.com`.
