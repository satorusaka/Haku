---
title: Music Assistant
description: Choose music, group speakers and see what plays next.
---

![Up next, Library, Speakers, Listening and Play here](pictures/music-assistant-dark.webp)

Needs Haku 0.3.0 and Music Assistant 2.11, or later.

## Set it up

1. In Music Assistant, open **Settings**, **Users**, and add a user for Haku with the ordinary role. Haku has the same limits as this user.
2. Sign in as that user, open **Settings**, **Profile**, **Security**, and choose **Create new token**.
3. In Studio, open **Extensions**, **Discover**, and install Music Assistant. Then open **Integrations**, **Add integration**, and choose **Connect** beside it. Enter its address, such as `http://192.168.1.20:8095`, and the token.

If Music Assistant runs as a Home Assistant app, open port 8095 in the app's network settings first.

The token lasts a year. Haku tells you when it runs out.

## Widgets

- **Up next** (2×1 to 8×8): the songs to come. Tap one to play it, or × to remove it.
- **Library** (2×2 to 2×8, 4×2 to 4×8): recents, playlists, albums, radio, recently added or suggestions. You choose whether a tap plays now, plays next or adds to the queue.
- **Speakers** (2×2 to 2×8, 4×2 to 4×8): which speakers play together, and how loud.
- **Play here** (2×1 to 4×1, 2×2, 4×2 to 4×4): moves the music from another room to this one.
- **Listening** (2×2, 4×2, 4×4 to 4×6): your last seven days. It starts empty.
- **Music**: a full page with the song, its controls, the queue and your speakers.

![The Music full page](pictures/music-assistant-page-dark.webp)

Your speakers also work with Haku's own Media widget and Now playing page.

## Good to know

- Anyone at the display can tap the controls. To hide the ×, turn off **Remove button** in Up next's settings.
- If Home Assistant has the same speakers, each shows up twice. Pick one of the two for your widgets.
- Speakers that Music Assistant can't play in sync aren't offered as a group.
- Apple Music and YouTube Music work through Music Assistant, with a paid subscription. Music Assistant has the steps for [Apple Music](https://www.music-assistant.io/music-providers/apple-music/) and [YouTube Music](https://www.music-assistant.io/music-providers/youtube-music/). If one stops playing, sign in to it again there.
