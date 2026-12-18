import { RequestError } from '@haku/browser'
import { displayV1 } from '@haku/browser/v1'
import { cachedDisplayId, clearV1Display } from './v1Cache.ts'

/**
 * Which display this browser is (HAK-406). Every kiosk opens the same address, /display, so the pairing cookie says
 * which display it is, or, offline, the display it last showed. A browser with neither shows the pairing screen.
 */
export type Identity =
  | { kind: 'paired'; displayId: string }
  | { kind: 'unpaired'; reason?: 'ended' | 'retired' }
  | { kind: 'unreachable' }

export async function resolveIdentity(signal?: AbortSignal): Promise<Identity> {
  try {
    const session = await displayV1.session(AbortSignal.any([AbortSignal.timeout(5000), ...signal ? [signal] : []]))
    return { kind: 'paired', displayId: session.displayId }
  } catch (error) {
    if (error instanceof RequestError && (error.status === 401 || error.status === 410)) {
      // The pairing ended or was never made: its saved pages go with it.
      await clearV1Display().catch(() => undefined)
      return { kind: 'unpaired', reason: error.status === 410 ? error.problem.code === 'DISPLAY_RETIRED' ? 'retired' : 'ended' : undefined }
    }
    // Haku can't be reached (or needs a newer display): start the last display shown from its saved pages, which
    // reconnects and updates on its own.
    const saved = await cachedDisplayId().catch(() => undefined)
    return saved ? { kind: 'paired', displayId: saved } : { kind: 'unreachable' }
  }
}
