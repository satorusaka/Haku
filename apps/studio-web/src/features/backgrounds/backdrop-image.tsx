import { v1ImageBlurSigma } from "@haku/contracts"
import { ImageFilterLayer, paintedWidth, type ImageFilter } from "@haku/renderer-react"
import { useState } from "react"

const middle = { x: 0.5, y: 0.5 }

/** What a filter is drawn with, besides the image. */
export type FilterInk = { keyColor: string; appearance: "light" | "dark" }

/**
 * An image as a background shows it: cropped around its focus point, dimmed, and blurred to the size it is drawn here.
 * With a filter, `src` is the blurred copy, since the filter goes over the blur. Fills its positioned parent.
 */
export function BackdropImage({ src, fit, focus = middle, dim, blur, filter, ink }: {
  src: string; fit: "fill" | "fit"; focus?: { x: number; y: number }; dim: number; blur: number; filter?: ImageFilter; ink?: FilterInk
}) {
  const [box, setBox] = useState({ width: 0, height: 0 })
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null)
  const sigma = blur > 0 && natural && box.width ? v1ImageBlurSigma(blur, paintedWidth(box, natural, fit)) : 0
  const image = <img alt="" src={src} className="size-full"
    ref={image => { if (image) setBox(current => current.width === image.clientWidth && current.height === image.clientHeight ? current : { width: image.clientWidth, height: image.clientHeight }) }}
    onLoad={event => setNatural({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
    style={{
      objectFit: fit === "fill" ? "cover" : "contain", objectPosition: `${focus.x * 100}% ${focus.y * 100}%`,
      filter: sigma > 0 ? `blur(${sigma}px)` : undefined, transform: sigma > 0 ? `scale(${1 + (4 * sigma) / Math.max(1, box.height)})` : undefined,
    }} />
  return <>
    {filter && ink ? <ImageFilterLayer {...{ src, filter, fit, focus }} {...ink} lowPower={false} preview>{image}</ImageFilterLayer> : image}
    {dim > 0 && <span className="absolute inset-0 bg-black" style={{ opacity: dim / 100 }} />}
  </>
}
