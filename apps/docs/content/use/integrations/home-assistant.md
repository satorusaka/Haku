---
title: Home Assistant
description: Show and control what is in Home Assistant.
---

![Climate, lights, a to-do list, a blind and charts](pictures/home-assistant-dark.webp)

Home Assistant comes with Haku. It connects over your network and shows changes at once.

## Set it up

![Connecting Home Assistant in Studio](pictures/connect-home-assistant-dark.webp)

1. In Studio, open **Integrations**, **Add integration**, and choose **Connect** beside Home Assistant.
2. Enter its address, such as `http://192.168.1.20:8123`, and choose **Test**.
3. Choose **Sign in with Home Assistant**.

To use a token instead, open your profile in Home Assistant, then **Security**, and create a long-lived access token. In Studio, choose **Use an access token instead** and paste it.

Haku can see and do what that Home Assistant user can.

## Choose what comes in

![The Settings tab of Home Assistant in Studio](pictures/home-assistant-settings-dark.webp)

Haku brings in everything at first. Open Home Assistant in Integrations, then **Settings**:

| Setting | What it does |
| --- | --- |
| Bring in | Everything, or only the areas or labels you choose |
| Kinds | Turns a kind off, such as **Covers** or **Sensors** |
| Also bring in, Leave out | Up to 50 single entities each |
| Hidden sensors, Diagnostic and config sensors | Off at first |
| Names | The entity's name, or its area and name |
| Read ahead | How far Haku reads calendars, from 1 week to 3 months |
| Allow from displays | Whether anyone at a display can control devices |

## What you can show

| In Home Assistant | Widgets |
| --- | --- |
| Lights | Light, Warmth, Slider |
| Switches, input booleans, groups | Switch, Icon switch |
| Buttons, scenes, scripts | Button |
| Numbers and selects | Slider, Stepper, Segmented Control |
| Fans | Fan |
| Climate | Climate |
| Covers | Blind, Cover, Garage door |
| Media players | Media, and the Now playing full page |
| Sensors | Readout, Status, Gauge and the charts |
| Calendars | The [Calendar](calendar.md) widgets |
| To-do lists | To-do, Shopping, and the [To-do list](../to-do-lists.md) full page |
| Weather | The [Weather](weather.md) widgets |

Charts read their history from Home Assistant, so they are full from the start.
