/**
 * Seconds before each new try at a picture that failed to load (HAK-537). A player can name a song's cover before it can
 * send it, so the first tries come soon; after the last one the picture is taken as missing.
 */
export const imageRetryGaps = [1, 2, 5, 10, 20, 40]

/**
 * Asks for a picture that has just failed again until it loads, then calls `onLoad` with it; nothing happens when every
 * try fails. Returns a function that stops asking.
 */
export function retryImage(url: string, onLoad: (image: HTMLImageElement) => void, crossOrigin?: 'anonymous') {
  let tries = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let stopped = false
  const wait = () => {
    const gap = imageRetryGaps[tries++]
    if (stopped || gap === undefined) return
    timer = setTimeout(() => {
      const image = new Image()
      if (crossOrigin) image.crossOrigin = crossOrigin
      image.onload = () => { if (!stopped) onLoad(image) }
      image.onerror = wait
      image.src = url
    }, gap * 1000)
  }
  wait()
  return () => { stopped = true; clearTimeout(timer) }
}
