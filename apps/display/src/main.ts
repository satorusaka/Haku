if (import.meta.env.VITE_HAKU_REACT_DISPLAY === '1') {
  void import('./react-entry.tsx')
} else {
  void import('./vue-entry.ts')
}
