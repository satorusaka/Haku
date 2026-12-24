import { useEffect, useState } from "react"
import { PuzzleIcon } from "@hugeicons/core-free-icons"
import { HakuIcon } from "@haku/renderer-react"
import { StudioIcon } from "@/components/haku/icon"
import { loadIconCatalog, useIconCatalog } from "@/features/editor/settings/icon-catalog"
import type { IntegrationProvider } from "@/api/client"

/**
 * A provider's logo (HAK-644), else the Material Symbol its description names, drawn once Studio's catalog loads, else
 * the extension one. For a row or a list; `IconTile` draws the same at larger sizes.
 */
export function ProviderIcon({ provider: { icon, iconUrl } }: { provider: Pick<IntegrationProvider, "icon" | "iconUrl"> }) {
  const [failed, setFailed] = useState<string>()
  useIconCatalog()
  useEffect(() => { if (icon) void loadIconCatalog() }, [icon])
  if (iconUrl && failed !== iconUrl) return <img alt="" src={iconUrl} width={20} height={20} onError={() => setFailed(iconUrl)} className="size-5 shrink-0" />
  return icon ? <HakuIcon name={icon} width={20} height={20} className="shrink-0 text-haku-secondary" />
    : <StudioIcon icon={PuzzleIcon} aria-hidden className="size-5 text-haku-secondary" />
}
