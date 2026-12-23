import type { V1ExtensionManifest } from "@haku/contracts"
import { HakuIcon } from "@haku/renderer-react"
import { PuzzleIcon } from "@hugeicons/core-free-icons"
import { useEffect, useState } from "react"
import { StudioIcon } from "@/components/haku/icon"
import { loadIconCatalog, useIconCatalog } from "@/features/editor/settings/icon-catalog"

/** An extension's own icon as the server drew it, else its symbol on a tile, else a puzzle piece (HAK-592). */
export function ExtensionIcon({ manifest: { icon, iconFile, repository, version }, size = 44, src }: {
  manifest: Pick<V1ExtensionManifest, "icon" | "iconFile" | "repository" | "version">
  size?: number
  /** The drawn icon of a build that isn't stored yet. */
  src?: string | null
}) {
  const [failed, setFailed] = useState<string>()
  useIconCatalog()
  useEffect(() => { if (icon) void loadIconCatalog() }, [icon])
  const shape = { width: size, height: size, borderRadius: size / 4 }
  if (iconFile && failed !== iconFile.sha256) {
    return <img alt="" src={src ?? `/api/v1/extensions/icon?${new URLSearchParams({ repository, version, digest: iconFile.sha256 })}`}
      onError={() => setFailed(iconFile.sha256)} style={shape} className="shrink-0 object-cover" />
  }
  return <span aria-hidden style={shape} className="grid shrink-0 place-items-center border border-haku-divider bg-haku-raised text-haku-secondary">
    {icon ? <HakuIcon name={icon} width={size / 2} height={size / 2} /> : <StudioIcon icon={PuzzleIcon} size={size / 2} />}
  </span>
}
