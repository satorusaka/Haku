import { HakuIcon } from "@haku/renderer-react"
import { Database01Icon } from "@hugeicons/core-free-icons"
import { useEffect } from "react"
import { StudioIcon } from "@/components/haku/icon"
import { loadIconCatalog, useIconCatalog } from "@/features/editor/settings/icon-catalog"

/** A Material Symbol as Studio draws it in a list, once its catalog loads; a neutral one for a kind without its own. */
export function KindIcon({ icon }: { icon: string | null }) {
  useIconCatalog()
  useEffect(() => { if (icon) void loadIconCatalog() }, [icon])
  return icon ? <HakuIcon name={icon} width={18} height={18} className="shrink-0 text-haku-secondary" />
    : <StudioIcon icon={Database01Icon} size={18} strokeWidth={1.5} aria-hidden className="shrink-0 text-haku-secondary" />
}
