// Every kiosk opens /display (HAK-406); /display/fixture is a local page for development and Studio parity checks.
// A long press would otherwise open the browser's context menu over a widget (HAK-432); text fields keep theirs.
addEventListener('contextmenu', (event) => {
  if (!(event.target instanceof Element && event.target.closest('input, textarea, [contenteditable="true"]'))) event.preventDefault()
})
// iPad Safari ignores user-scalable=no, so stop its pinch zoom here.
addEventListener('gesturestart', (event) => event.preventDefault())
const page = location.pathname.split('/').filter(Boolean).at(-1) ?? ''
if (import.meta.env.DEV && import.meta.env.MODE === 'lab') {
  void import('./lab-entry.tsx')
} else if (import.meta.env.DEV || page === 'fixture') {
  void import('./fixture.tsx')
} else {
  void import('./react-entry.tsx')
}
