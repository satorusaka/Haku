---
title: Set up a screen
description: Pair a tablet, a wall panel or any browser with Haku.
---

Any screen with a current browser works: a tablet, a Raspberry Pi with a monitor, an old laptop.

## Pair it

1. On the screen, open Haku's address with `/display` after it, such as `https://haku.example.com/display`, or `http://192.168.1.20:3000/display` without HTTPS. It shows a code.

   ![The code on a new screen](pictures/display-code-dark.webp)

2. In Studio, choose **Displays**, **Add display**, and enter the code. Or scan the QR code on the screen with your phone.
3. Check that it is the right screen, name it, and choose **Add display**.

   ![Adding a display](pictures/add-display-dark.webp)

4. [Make its pages](pages.md) and publish them.

The screen stays paired after a restart. The address is the same for every screen.

## Get the screen ready

- **Full screen:** on an iPad or iPhone, use **Share**, **Add to Home Screen** in Safari and open Haku from there. On other devices, use the browser's kiosk mode or a kiosk app.
- **Stay on:** turn off sleep and auto-lock in the device's own settings. Haku can dim the screen, but doesn't keep it awake.
- **Start by itself:** set the address as the browser's home page.
- **One app only:** use Guided Access on an iPad, or app pinning on Android.

Set up [HTTPS](reverse-proxy.md) if you can. Without it, a screen that restarts while the server is away stays empty until the server is back.

An older tablet can be slow. Turn on **Low power** in [Display settings](display-settings.md#behaviour).

## Calibrate it

![Checking the edges of the screen](pictures/display-calibrate-dark.webp)

Haku measures the screen when you pair it. Calibrate when the size changes later, such as when you change to a different screen or hide the browser's bars. The display then says **Screen size changed**.

1. Tap that notice, or open the display's settings and choose **Calibrate…**.
2. If you can see all four corners, choose **Use this screen**.

Haku moves the pages onto the new grid and shows them right away. Widgets that no longer fit go to the [work board](pages.md#widgets-without-a-place).

If you turned the screen, Haku asks whether to switch the layout or keep both. Keep both only for a screen that you turn often.

## Design first, pair later

In **Add display**, choose **Create without a screen**. When the screen is there, enter its code on the display's page and choose **Pair screen**.

## Swap the screen

1. Open `/display` on the new screen.
2. On the display's page in Studio, choose **Replace screen** and enter the code.

The new screen gets the same pages and settings. The old one shows a code again.

## Remove a screen

- **Unpair** disconnects the screen and keeps the display with its pages.
- **Retire display**, in the **…** menu, removes the display.
