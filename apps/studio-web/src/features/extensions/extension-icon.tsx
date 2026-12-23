import type { V1ExtensionManifest } from "@haku/contracts"
import { HakuIcon } from "@haku/renderer-react"
import { PuzzleIcon } from "@hugeicons/core-free-icons"
import { useEffect } from "react"
import { StudioIcon } from "@/components/haku/icon"
import { loadIconCatalog, useIconCatalog } from "@/features/editor/settings/icon-catalog"

/** An extension's symbol on a tile, or a puzzle piece when its manifest names none. */
export function ExtensionIcon({ manifest: { icon } }: { manifest: Pick<V1ExtensionManifest, "icon"> }) {
  useIconCatalog()
  useEffect(() => { if (icon) void loadIconCatalog() }, [icon])
  return <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-[11px] border border-haku-divider bg-haku-raised text-haku-secondary">
    {icon ? <HakuIcon name={icon} width={22} height={22} /> : <StudioIcon icon={PuzzleIcon} className="size-5.5" />}
  </span>
}
