# Covers

Status: development (Milestone 6, HAK-262 and HAK-263). Plan: Widget Framework doc 29.

A cover is a Full Page widget that the display shows above its pages for an event, such as media starting to play.
There's no separate cover kind: any widget with a `page` layout can be a cover by declaring which event kinds it
presents. The same package still works as a page widget, so [Now playing](../../../examples/widgets/now-playing.ts)
uses the same layout and controls in both places.

```ts
const player = input('player', 'media.playback.v1')
widget('demo.now-playing', '1.0.0', 'Now playing', [player], { 'page/landscape': …, 'page/portrait': … },
  {}, palette, undefined, [presents('media.playing', player)])
```

## Presenting an event

- `presents` lists host event kinds and the input each one fills. While the cover shows, the host binds that input to
  the event's resource. The input's capability must match the kind's (`EVENT_INPUT`). Each kind is listed once.
- Event kinds are the host's: `media.playing` (capability `media.playback.v1`, closes 30 seconds after playback stops).
  Integrations raise them through the extension runtime (HAK-264). The lab raises them with **Send test**.
- `$event` gives read-only `kind`, `title`, `at` and `source` (the resource's name). Only a cover's page layout reads it.

## Host-owned nodes

A cover places and styles these, and the host decides what they do. On a page they draw nothing.

- `countdown()` shows "Back to Home in 0:42" once the cover's time is running out.
- `dismissCover(label, style?)` is a labelled Dismiss.

Every dismissible cover also gets the system swipe zone: the full width of the bottom 48 px, with a handle bar that casts a
soft shadow. The cover follows the finger up; past a quarter of its height, or a flick, it closes, otherwise it springs back.
Reduced motion and low power don't follow the finger and fade on release. Taps and horizontal swipes do nothing, so a
stray touch near the bottom edge never closes a cover. Screen readers and keyboards get a Close button. Critical covers show none. A cover shows no complication slots.

While someone is using the display (touched within the idle time), a normal event shows as a pill at the top centre
instead (doc 35): its icon, title and source. Tap it to open the full cover, or swipe it up to dismiss the occurrence.
When the display goes idle the pill becomes the full cover, which then stays until closed. Swiping a cover away shrinks
it back to the pill (HAK-417), which stays, even when the display goes idle, until someone opens it or swipes it away. Critical events always take
over. While nobody is using the display, a normal cover draws its widget's `ambient` variant (Now playing: the
artwork and title, centred), and the first touch brings back the controls. Try it at `/display/fixture?covers`.

## On the Display

The cover layer holds one cover at a time and the page to return to. Precedence, highest first: critical cover, cover,
rotate. A newer signal of the same rank supersedes the older one, a lower one waits and is dropped if it
expires while waiting, and a repeat of the showing occurrence extends it. On close the display returns to the page it
left if that page is still published and nobody navigated since, otherwise Home. The rules live in
`apps/display/src/cover-runtime.ts` with table tests.

There is no screen saver layer (doc 35, HAK-379): a Full Page Home is the screen saver. After the idle time on Home the
display rests there in the widget's ambient variant, and the first touch only wakes it (`apps/display/src/resting.ts`).
A kind can name a built-in cover (`builtInCover` in `displayEventKinds`): publishing adds a cover page with it when the
display has no cover of its own for the kind, so media covers every display with Now playing without anyone adding a
cover (HAK-417). These pages live only in the display's revision; Studio's revision reads leave them out, and its page
picker lists only covers from other widgets. When nothing presents an event kind, a plain built-in cover shows the event's title and source.

## Bringing a cover back

`modify(node, opensCover('media.playing', player))` makes a node, such as Media's artwork, bring back the display's cover
for that event while the resource bound to `player` has one, even after someone dismissed it. Otherwise the node is not a
button. The input's capability must match the kind's (`EVENT_INPUT`).

## Events

Integrations raise events through `ctx.events` (see [runtime modules](../runtime-modules.md#events)) or the built-in
adapters. The host owns the kinds in `displayEventKinds`: each names its resource's capability, how long it lingers after it
resolves, its urgency and the reaction it suggests. `safety.smoke` is the first critical kind.

Each display has a reaction per kind: **Cover**, **Rotate** or **Off**. The integration's reaction caps every display's,
so turning a kind off on the integration turns it off everywhere (`effectiveReaction` in the contracts). A display only
reacts to resources in its own Space; critical kinds reach every display. A normal cover with no published cover widget
rotates to a page that shows the resource, else uses the plain cover. A critical kind shows as a cover or not at all,
and only the Owner can choose Off (`reactionChangeIssue`). A critical cover outranks every other cover, which waits
underneath, and has no handle bar: it stays until the integration resolves it. Smart rotate's media and calendar
signals enter the same precedence as rotates (`smartRotateSignal`).

In production (HAK-326) covers are published with the pages as cover pages, each display's reactions live in its settings, and the server's display events engine sends covers in the runtime snapshot. See [production](production.md#full-page-pages-and-covers-hak-326).

## In the lab

- Publish a Full Page placement as the page, or with **Set as cover for media.playing**.
- **Send test** raises the event for the chosen resource and **Stop** resolves it.
- Open the Display with `?idle=SECONDS` to shorten the wait before a Full Page page rests, and `?display=living` or `?display=kitchen`
  to choose which lab display it is. The Kitchen player is **Media artwork**; the smoke alarm is in the Hall.
- Pressing Play on a page or cover bound to **Media playing** or **Media artwork** runs the lab extension
  (`apps/server/dev/widgets/lab-extension.js`) in the production sandbox, which raises `media.playing` with `ctx.events`.
- The **Events** panel sets the integration's and each display's reaction. **Acting as** switches between Owner and
  Editor, since the lab has no sign-in.
