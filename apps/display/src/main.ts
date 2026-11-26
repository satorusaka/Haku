// The paired display, or a local fixture page for development and Studio parity checks.
const displayId = location.pathname.split('/').filter(Boolean).at(-1) ?? ''
if (import.meta.env.DEV || displayId === 'fixture') {
  void import('./fixture.tsx')
} else {
  void import('./react-entry.tsx')
}
