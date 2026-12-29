const storage = "haku.studio.return"
const pages = /^\/(?:overview|displays|integrations|spaces|people|account|activity|extensions|setup)(?:[/?]|$)/

/** The Studio page to open after signing in. */
export const returnPath = (from: string | null | undefined) => from && pages.test(from) ? from : "/overview"

/** The provider sends the browser back to Studio's start, so this tab keeps the page that was asked for. */
export function keepReturnPath(path: string) {
  try { sessionStorage.setItem(storage, path) } catch { /* Studio opens on the Overview instead. */ }
}

export function keptReturnPath() {
  try { return returnPath(sessionStorage.getItem(storage)) } catch { return returnPath(null) }
}

export function forgetReturnPath() {
  try { sessionStorage.removeItem(storage) } catch { /* Nothing was kept. */ }
}
