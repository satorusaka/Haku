// THROWAWAY MOCK: stand-ins for the icon file each release would ship. The last extension ships none, so it shows the fallback.
import { useEffect, type ReactNode } from "react"
import { HakuIcon } from "@haku/renderer-react"
import { loadIconCatalog, useIconCatalog } from "@/features/editor/settings/icon-catalog"
import { cn } from "@/lib/utils"
import type { Ext } from "./redesign"

const art: Record<string, { from: string; to: string; mark: ReactNode }> = {
  directions_bus: { from: "#3ddc84", to: "#0b8f5a", mark: <><rect x="16" y="13" width="32" height="34" rx="7" fill="#fff" /><rect x="20" y="18" width="24" height="14" rx="3" fill="#0b8f5a" /><circle cx="23" cy="40" r="2.6" fill="#0b8f5a" /><circle cx="41" cy="40" r="2.6" fill="#0b8f5a" /><rect x="19" y="46" width="7" height="6" rx="2" fill="#fff" /><rect x="38" y="46" width="7" height="6" rx="2" fill="#fff" /></> },
  hard_drive: { from: "#5b7cfa", to: "#2b3fb8", mark: <><path d="M32 14a18 18 0 1 0 18 18H32Z" fill="#fff" opacity=".92" /><path d="M36 10a18 18 0 0 1 18 18H36Z" fill="#fff" opacity=".5" /></> },
  solar_power: { from: "#ffc244", to: "#f07a1c", mark: <><circle cx="32" cy="32" r="10" fill="#fff" />{Array.from({ length: 8 }, (_, index) => <rect key={index} x="30" y="11" width="4" height="7" rx="2" fill="#fff" transform={`rotate(${index * 45} 32 32)`} />)}</> },
}
export function Logo({ ext, size, ring }: { ext: Ext; size: number; ring?: boolean }) {
  useIconCatalog()
  useEffect(() => { void loadIconCatalog() }, [])
  const own = ext.icon ? art[ext.icon] : undefined
  const id = `logo-${ext.icon}`
  const shape = { width: size, height: size, borderRadius: size / 4 }
  return <span aria-hidden style={shape} className={cn("grid shrink-0 place-items-center overflow-hidden", !own && "border border-haku-divider bg-haku-raised text-haku-secondary", ring && "ring-4 ring-background")}>
    {own ? <svg viewBox="0 0 64 64" className="size-full"><defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop stopColor={own.from} /><stop offset="1" stopColor={own.to} /></linearGradient></defs><rect width="64" height="64" fill={`url(#${id})`} />{own.mark}</svg>
      : <HakuIcon name={ext.icon ?? "extension"} width={size / 2} height={size / 2} />}
  </span>
}
