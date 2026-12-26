const reloadedKey = 'haku-display-reloaded-for'
/** How long to wait before reloading for the same app again, when a reload brought back the earlier one. */
const retryMs = 10 * 60_000

type Browser = {
  /** The address of the app this page runs. */
  running: string | undefined
  fetch: (path: string, options: RequestInit) => Promise<Response>
  /** Kept for as long as the tab is open, so it outlasts the reload. */
  storage: Pick<Storage, 'getItem' | 'setItem'>
  reload: () => void
  now: () => number
}

/** The address of the app a display shell starts. A build names it after its content, so any change to the app changes it. */
export function appEntry(html: string): string | undefined {
  const script = html.match(/<script\b[^>]*\btype="module"[^>]*>/)?.[0]
  return script?.match(/\bsrc="([^"]+)"/)?.[1]
}

/**
 * Reloads the page when the server has another build of the display app than the one running (HAK-712). A kiosk stays open
 * for months, so after a Haku update its page would otherwise check new widgets with the earlier app's rules and leave
 * out those that use anything newer. Answers true when the page is reloading.
 */
export async function reloadForUpdate(browser: Browser = {
  running: document.querySelector('script[type="module"][src]')?.getAttribute('src') ?? undefined,
  fetch: (path, options) => fetch(path, options), storage: sessionStorage, reload: () => location.reload(), now: () => Date.now(),
}): Promise<boolean> {
  const { running, storage } = browser
  try {
    if (!running) return false
    const response = await browser.fetch('/display/shell', { cache: 'no-store', signal: AbortSignal.timeout(5000) })
    const served = response.ok ? appEntry(await response.text()) : undefined
    if (!served || served === running) return false
    // A reload can bring the earlier app back, such as from the offline copy when the server goes away again.
    const [entry, at] = JSON.parse(storage.getItem(reloadedKey) ?? '[]') as [string?, number?]
    if (entry === served && browser.now() - (at ?? 0) < retryMs) return false
    storage.setItem(reloadedKey, JSON.stringify([served, browser.now()]))
  } catch { return false }
  browser.reload()
  return true
}
