export type Theme = 'dark' | 'light'

const preferenceKey = 'haku.studio.theme'

export function readTheme(): Theme {
  try {
    return localStorage.getItem(preferenceKey) === 'light' ? 'light' : 'dark'
  } catch {
    return 'dark'
  }
}

export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme
}

export function saveTheme(theme: Theme) {
  applyTheme(theme)
  try {
    localStorage.setItem(preferenceKey, theme)
  } catch {
    // The selected theme still applies when browser storage is unavailable.
  }
}
