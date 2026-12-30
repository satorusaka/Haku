import { v1ImageBlurSigma } from "@haku/contracts"
import { ImageFilterCanvas, filterInk, paintedWidth, type ImageFilter } from "@haku/renderer-react"
import { useState } from "react"

const middle = { x: 0.5, y: 0.5 }

/** An image as a background shows it: cropped around its focus point, dimmed, and blurred to the size it is drawn here. Fills its positioned parent. */
export function BackdropImage({ src, fit, focus = middle, dim, blur, filter, keyColor = "#4cd2ab", appearance = "dark" }: {
  src: string; fit: "fill" | "fit"; focus?: { x: number; y: number }; dim: number; blur: number; filter?: ImageFilter; keyColor?: string; appearance?: "light" | "dark"
}) {
  const [box, setBox] = useState({ width: 0, height: 0 })
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null)
  const sigma = blur > 0 && natural && box.width ? v1ImageBlurSigma(blur, paintedWidth(box, natural, fit)) : 0
  return <>
    <img alt="" src={src} className="size-full"
      ref={image => { if (image) setBox(current => current.width === image.clientWidth && current.height === image.clientHeight ? current : { width: image.clientWidth, height: image.clientHeight }) }}
      onLoad={event => setNatural({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
      style={{
        objectFit: fit === "fill" ? "cover" : "contain", objectPosition: `${focus.x * 100}% ${focus.y * 100}%`,
        filter: sigma > 0 ? `blur(${sigma}px)` : undefined, transform: sigma > 0 ? `scale(${1 + (4 * sigma) / Math.max(1, box.height)})` : undefined,
      }} />
    {filter && box.width > 0 && <ImageFilterCanvas src={src} filter={filter} fit={fit} focus={focus} {...filterInk(keyColor, appearance)} dark={appearance === "dark"} lowPower={false} previewScale={box.width / 640} minPixelRatio={box.width < 100 ? 5 : 2} />}
    {dim > 0 && <span className="absolute inset-0 bg-black" style={{ opacity: dim / 100 }} />}
  </>
}
