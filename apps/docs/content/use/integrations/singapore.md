---
title: Singapore buses and trains
description: Show the next buses at your stop, and how the MRT and LRT are running.
---

![Bus arrivals, Bus departures and Favourite buses](pictures/singapore-buses-dark.webp)

![Train lines, Train line map and Train status](pictures/singapore-trains-dark.webp)

This is a [community extension](../extensions.md#community-extensions), not an official one. You can also [add its repository yourself](../extensions.md#your-own-repositories).

## Set it up

1. Ask for an account key at [LTA DataMall](https://datamall.lta.gov.sg/content/datamall/en/request-for-api.html).
2. In Studio, open **Extensions**, turn on **Community extensions**, and install it. Or choose **Add repository** and paste `satorusaka/haku-sg-bus-arrivals`.
3. Open **Integrations**, **Add integration**, choose **Connect** beside Singapore buses and trains, and enter the key.
4. On the integration's **Settings** tab, add up to 30 bus stops, by name or by the five-digit code on the pole. Set **Location** to see the nearest first.

The train widgets need no stops.

## Bus widgets

- **Bus arrivals** (4×2, 4×4, 6×3): the next bus large, the rest under it.
- **Bus departures** (2×2, 4×2, 4×4, 6×3): every service, in order of number.
- **Favourite buses** (2×1, 2×2, 4×2): only the services you star.

To star services, drag them into **Favourites** in the widget's settings.

| On the widget | Means |
| --- | --- |
| Green, amber or red | Seats, standing room, or nearly full |
| **Arr** | Less than a minute away |
| Faded time | From the timetable, not the bus's GPS |
| Moon | The last bus tonight |
| Hourglass | Running, with no estimate |
| No-entry sign | Not running now |

## Train widgets

- **Train lines** (2×2, 2×4, 3×3, 4×2, 4×4): all nine MRT and LRT lines, each normal, delayed or disrupted.
- **Train status** (2×1, 2×2, 4×2, 4×4): quiet while all is well. In trouble, it shows the line, the delay and free buses.
- **Train line map** (2×2, 4×2, 4×4, 4×6): one line, with the affected stretch in yellow.

"Normal" means LTA has no alert for the line.
