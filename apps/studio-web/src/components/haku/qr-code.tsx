import { useMemo } from "react"
import { encode } from "uqr"

import { cn } from "@/lib/utils"

type QrCodeProps = {
  /** The exact text to encode, such as the full pairing URL. */
  value: string
  /** Accessible description of what the code opens. */
  label: string
  className?: string
}

/**
 * Shared / QR code: a real, scannable code rendered as crisp SVG at any size, fully offline.
 * Error correction M with a 4-module quiet zone.
 *
 * A QR code needs dark modules on a light quiet zone in both themes, and no Studio token is
 * defined for that yet (requested as Studio/QR surface). Until then: Control/Knob, which is white
 * in both themes, for the quiet zone, and Display/Well, which is near-black in both, for modules.
 */
export function QrCode({ value, label, className }: QrCodeProps) {
  const { size, path } = useMemo(() => {
    const qr = encode(value, { ecc: "M", border: 4 })
    let d = ""
    qr.data.forEach((row, y) =>
      row.forEach((dark, x) => {
        if (dark) d += `M${x} ${y}h1v1h-1z`
      })
    )
    return { size: qr.size, path: d }
  }, [value])

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
      className={cn("block aspect-square rounded-md", className)}
    >
      <rect width={size} height={size} className="fill-control-knob" />
      <path d={path} className="fill-display-well" />
    </svg>
  )
}
