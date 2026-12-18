// Every kiosk opens /display (HAK-406); /display/fixture is a local page for development and Studio parity checks.
const page = location.pathname.split('/').filter(Boolean).at(-1) ?? ''
if (import.meta.env.DEV && import.meta.env.MODE === 'v3') {
  void import('./v3-entry.tsx')
} else if (import.meta.env.DEV || page === 'fixture') {
  void import('./fixture.tsx')
} else {
  void import('./react-entry.tsx')
}
