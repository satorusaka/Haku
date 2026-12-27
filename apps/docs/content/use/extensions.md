---
title: Extensions
description: Add widgets and services to Haku, and choose whose extensions you see.
---

Extensions add widgets and connect services. Find them in Studio under **Extensions**, **Discover**, as rows, a grid or a table.

![Discover](pictures/ext-discover-dark.webp)

## Where they come from

| Source | Who makes them | What Haku checks |
| --- | --- | --- |
| Built in | Haku | They come with Haku and update with it. |
| Official | Haku | Haku makes and tests them. |
| Community | Other people | Each release is checked automatically. Nobody at Haku tests it. |
| Yours | Anyone whose repository you add | Haku only checks that the files match the release. |

Every extension runs in a sandbox. It reaches only the addresses and devices it lists, and you see that list before you install it.

## Install one

1. In **Discover**, choose **Install**. Choose the name instead to read about it first.
2. Check what it can reach, and choose **Install and allow**.

   ![What an extension can reach](pictures/ext-install-dark.webp)

3. If it connects to a service, choose **Set up connection** and [fill in what it asks for](add-an-integration.md#connect-one).

Its widgets are then in **Add widget** in the [editor](pages.md).

## Community extensions

They are off until you turn them on.

1. Open **Discover** and choose **Turn on** under **Community extensions**. If you hid that card, use the switch beside **Community catalog** in **Sources**.
2. Read what Haku does and doesn't check, and choose **Turn on**.

![The community catalog in Discover](pictures/ext-community-dark.webp)

Community extensions then show in Discover with a **Community** label. Choose **Community** beside the search to see only those.

- **Help:** the person who made it answers questions. Its page in Studio links to where you ask them.
- **Updates:** Haku tells you about an update and waits for you. To let one extension update by itself, change **Updates** on its page.
- **Turn it off:** use the switch in **Sources**. What you installed keeps working and still gets updates.

### When one is blocked

If a community extension turns out to be harmful, Haku stops it within about an hour, even if you turned the catalog off. **Overview** and your notifications say so, with the reason.

Its settings and widgets stay, but the widgets show no new data. On the extension's page:

- Choose **Update** when there is a fixed version. It works again right away.
- Choose **Remove** if you don't want to wait. If it had a password or key, change it at the service too.

Haku doesn't block extensions from repositories you added yourself.

## Updates

Haku looks for updates once a day. **Extensions**, **Updates** shows each one with its release notes.

Choose **Update all** to install them together. It skips an update that asks for more access, changes settings, or takes something off a display. Those stay on the page, each with its own button.

## Your own repositories

Add an extension that is in no catalog, such as your own. Only add ones from people you trust.

![Adding a repository](pictures/ext-add-repository-dark.webp)

1. In **Discover**, choose **Add repository**.
2. Paste the address of a public GitHub repository, and choose **Add repository**.
3. It shows under **Just added**. Choose **Install**.

Haku tells you about its updates and doesn't install them by itself. To take the repository away, use **Sources**. An extension you installed from it stays.

## Sources

**Sources** lists where your extensions come from.

![Sources](pictures/ext-sources-dark.webp)

- **GitHub account:** GitHub allows 60 checks an hour without one. Connect one if Studio says that the limit is reached.
- **Developer mode:** install an extension from a file, or try one while you write it. [Make an extension](../extend/make-an-extension.md) explains how.

## Remove one

Open **Installed**, and choose **Remove** in the **…** menu. This also removes its widgets from your displays, and its connections.
