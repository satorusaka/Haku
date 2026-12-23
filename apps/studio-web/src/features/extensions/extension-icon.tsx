import type { V1ExtensionManifest } from "@haku/contracts"
import { HakuIcon } from "@haku/renderer-react"
import { PuzzleIcon } from "@hugeicons/core-free-icons"
import { useEffect, useState } from "react"
import { StudioIcon } from "@/components/haku/icon"
import { loadIconCatalog, useIconCatalog } from "@/features/editor/settings/icon-catalog"

/** An extension's own icon as the server drew it, else its symbol on a tile, else a puzzle piece (HAK-592). */
export function ExtensionIcon({ manifest: { icon, iconFile, repository, version } }: {
  manifest: Pick<V1ExtensionManifest, "icon" | "iconFile" | "repository" | "version">
}) {
  const [failed, setFailed] = useState<string>()
  useIconCatalog()
  useEffect(() => { if (icon) void loadIconCatalog() }, [icon])
  if (iconFile && failed !== iconFile.sha256) {
    return <img alt="" src={`/api/v1/extensions/icon?${new URLSearchParams({ repository, version, digest: iconFile.sha256 })}`}
      onError={() => setFailed(iconFile.sha256)} className="size-11 shrink-0 rounded-[11px] object-cover" />
  }
  return <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-[11px] border border-haku-divider bg-haku-raised text-haku-secondary">
    {icon ? <HakuIcon name={icon} width={22} height={22} /> : <StudioIcon icon={PuzzleIcon} className="size-5.5" />}
  </span>
}
