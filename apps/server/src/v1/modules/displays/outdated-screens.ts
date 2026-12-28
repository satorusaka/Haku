import type { RuntimeChanges } from '../runtime/changes.ts'

/** How long before a screen that came back with the same earlier version is asked again. */
const retryMs = 60 * 60_000

/**
 * Reloads a screen that reports another Haku version than the server's (HAK-803). A display checks for a new app only
 * when it connects, so one whose check failed then, or whose app is from before that check, would keep running the
 * earlier version for as long as it stays connected.
 */
export function createOutdatedScreens(serverVersion: string, reload: RuntimeChanges['reload'], now = () => Date.now()) {
  const asked = new Map<string, { version: string; at: number }>()
  return (pairingId: string, displayId: string, version: string) => {
    if (version === serverVersion) { asked.delete(pairingId); return }
    const last = asked.get(pairingId)
    if (last?.version === version && now() - last.at < retryMs) return
    // Only a screen that is connected hears it; the others are asked at their next report.
    if (reload(displayId)) asked.set(pairingId, { version, at: now() })
  }
}
