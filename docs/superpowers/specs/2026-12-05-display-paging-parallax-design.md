# Display paging and background parallax: brief

Jimmy's brief, 2026-12-05, as given.

Improve paging and background motion in Haku Display. Start from current `main` in a fresh worktree and use the current Display as the reference for how swiping should feel.

Investigate and fix the widget flash during page changes, especially Media album covers. Trace what happens during the drag, release, and settle to determine why widgets appear to refresh. Keep visible and adjacent page widgets mounted so loaded artwork and widget state survive swipes. A normal page change should not fetch a new widget snapshot. When the track actually changes, keep the current cover and tint visible until the replacement image is decoded. Use the existing fallback for missing or failed artwork.

Preserve responsive paging on touch, mouse, and trackpad. Quick flicks should advance a page. Slow, short drags should snap back. Support quick reversals and successive swipes while a slide is still settling. Preserve slider gestures, widget taps, keyboard navigation, Home, Settings, and Smart Rotate.

Add subtle, swipe-driven parallax to page-specific image and shader backgrounds. Keep the shared Display background fixed. Page-specific backgrounds should move at roughly one quarter of the foreground speed, capped at 24 CSS pixels, and blend as the swipe progresses. Preserve the existing crop, focal point, dimming, and widget styling. Hold shader frames during the swipe and resume them when the page settles. Disable parallax in Low Power and use immediate page changes with reduced motion. Keep the changes within Display and the shared renderer.

Verify paging before adding parallax. Compare the same published Display, browser, viewport, and gestures before and after. Test the 800 × 480 reference display, a compact portrait profile, and a wider browser window. Add a browser regression that verifies the Media cover remains the same loaded element through a swipe and return. Run typecheck, build, and the Display regression suite. Deliver the paging fix and parallax as independently reviewable changes, with a before-and-after recording and a ready-to-test preview link.
