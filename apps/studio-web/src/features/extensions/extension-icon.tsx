import type { V1ExtensionManifest } from "@haku/contracts"
import { HakuIcon } from "@haku/renderer-react"
import { PuzzleIcon } from "@hugeicons/core-free-icons"
import { useEffect, useState } from "react"
import { StudioIcon } from "@/components/haku/icon"
import { loadIconCatalog, useIconCatalog } from "@/features/editor/settings/icon-catalog"

/** A picture, else a symbol on a tile, else a puzzle piece. The symbol also stands in for a picture that fails to load. */
export function IconTile({ src, icon, size }: { src: string | null; icon?: string | null; size: number }) {
  const [failed, setFailed] = useState<string>()
  useIconCatalog()
  useEffect(() => { if (icon) void loadIconCatalog() }, [icon])
  const shape = { width: size, height: size, borderRadius: size / 4 }
  if (src && failed !== src) return <img alt="" src={src} onError={() => setFailed(src)} style={shape} className="shrink-0 object-cover" />
  return <span aria-hidden style={shape} className="grid shrink-0 place-items-center border border-haku-divider bg-haku-raised text-haku-secondary">
    {icon ? <HakuIcon name={icon} width={size / 2} height={size / 2} /> : <StudioIcon icon={PuzzleIcon} size={size / 2} />}
  </span>
}

/** An extension's own icon as the server drew it, else its symbol (HAK-592). */
export function ExtensionIcon({ manifest: { icon, iconFile, repository, version }, size = 44, src }: {
  manifest: Pick<V1ExtensionManifest, "icon" | "iconFile" | "repository" | "version">
  size?: number
  /** The drawn icon of a build that isn't stored yet. */
  src?: string | null
}) {
  return <IconTile size={size} icon={icon} src={iconFile
    ? src ?? `/api/v1/extensions/icon?${new URLSearchParams({ repository, version, digest: iconFile.sha256 })}` : null} />
}
