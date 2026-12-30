---
title: Add an integration
description: Connect a service, choose what comes in, and fix a connection.
---

An integration connects Haku to a service or device. What it brings in, such as lights, calendars or servers, are resources, and [widgets](widgets.md) show them.

## Connect one

![Integrations you can add](pictures/int-add-dark.webp)

1. Open **Integrations**, **Add integration**. Each shows what it brings in, what it asks for and its widgets.
2. Choose **Connect**. If it says **Needs install**, [install its extension](extensions.md#install-one) first.
3. Fill in what it asks for. **Test** checks the address before you go on.

   ![Connecting Home Assistant](integrations/pictures/connect-home-assistant-dark.webp)

4. Choose **Connect**, or sign in to the service if it asks.

The steps for each are in [Integrations](integrations/index.md). To connect a second one of the same kind, such as another calendar account, choose **Add another**.

Use an address that the Haku server can reach. `localhost` is the server's own container, so put the device's address there instead, such as `<device-ip>:8080`.

## Check on it

![The page of Home Assistant](pictures/int-overview-dark.webp)

Choose an integration under **Connected**. Its page shows where its widgets are, what it can reach, and its log.

## Choose what comes in

**Resources** lists everything it brings in. Turn off what you don't want to see when you pick a resource.

![The resources of Home Assistant](pictures/int-resources-dark.webp)

Some integrations also have **Settings**, for example to [leave out whole kinds](integrations/home-assistant.md#choose-what-comes-in).

## Allow control

**Device control** decides whether displays can change things, or only show them. Anyone at a display can use its controls.

## Fix a connection

A problem shows at the top of the integration's page with a button that fixes it, such as **Reconnect** or **Sign in again**. If that doesn't help:

- Open **Edit connection** and check the address.
- Look in **Log** for the reason.

## Move to another one

**Replace with another…** in the **…** menu moves your widgets to a different integration, such as a new Home Assistant. Add the new one first. Haku matches the resources, and you check them before anything changes.

## Remove one

In the **…** menu, **Disable connection** stops it and keeps its settings. **Retire connection** removes it, along with the widgets that need it. To keep those widgets, replace it instead.
