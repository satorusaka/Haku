import { useMemo } from "react"
import { encode } from "uqr"

export function QrCode({ value, label }: { value: string; label: string }) {
  const { size, path } = useMemo(() => {
    const qr = encode(value, { ecc: "M", border: 4 })
    let path = ""
    qr.data.forEach((row, y) => row.forEach((dark, x) => {
      if (dark) path += `M${x} ${y}h1v1h-1z`
    }))
    return { size: qr.size, path }
  }, [value])

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
      className="block aspect-square w-40 shrink-0 rounded-lg"
    >
      <rect width={size} height={size} fill="var(--haku-studio-qr-surface)" />
      <path d={path} fill="var(--haku-studio-qr-ink)" />
    </svg>
  )
}
