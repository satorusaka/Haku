import { useEffect } from "react"
import { PuzzleIcon } from "@hugeicons/core-free-icons"
import { HakuIcon } from "@haku/renderer-react"
import { StudioIcon } from "@/components/haku/icon"
import { loadIconCatalog, useIconCatalog } from "@/features/editor/settings/icon-catalog"
import type { IntegrationProvider } from "@/api/client"

/** The icon a provider's description names, a Material Symbol drawn once Studio's catalog loads, else the extension one. */
export function ProviderIcon({ provider }: { provider: Pick<IntegrationProvider, "icon"> }) {
  useIconCatalog()
  useEffect(() => { if (provider.icon) void loadIconCatalog() }, [provider.icon])
  return provider.icon ? <HakuIcon name={provider.icon} width={20} height={20} className="shrink-0 text-haku-secondary" />
    : <StudioIcon icon={PuzzleIcon} aria-hidden className="size-5 text-haku-secondary" />
}
