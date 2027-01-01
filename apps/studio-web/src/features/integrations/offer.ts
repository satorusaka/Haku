import { useMemo } from "react"
import { connectionSettingType, type V1ExtensionConnectionSetting, type V1ExtensionManifest } from "@haku/contracts"
import type { WidgetManifest } from "@haku/contracts/widgets"
import type { IntegrationProvider } from "@/api/client"
import { useWidgetIntegrations } from "@/api/queries"
import { isPhotoWidget, type CatalogEntry } from "@/features/editor/catalog"
import { useWidgetCatalog } from "@/features/editor/use-widget-catalog"
import { worksWith } from "@/features/editor/widget-picker"
import { neededSettings } from "./connection-settings"
import { kindOf, kindsOf, type ResourceKind } from "./resource-kinds"

export const photosKind: ResourceKind = { id: "photos", label: "Photos", icon: "photo_library" }

/** What an integration brings: its kinds of resources, and the widgets it can fill, its own first. Undefined while loading. */
export type Offer = { kinds: ResourceKind[]; widgets?: WidgetManifest[] }

const inputsOf = (widgets: readonly WidgetManifest[]) => widgets.flatMap(widget => Object.values(widget.inputs).map(input => input.capability))
const kindsWith = (capabilities: readonly string[], photos: boolean) => [...photos ? [photosKind] : [], ...kindsOf([...new Set(capabilities)])]

/** What each provider offers, before and after it is connected. */
export function useOffers(): (provider: IntegrationProvider) => Offer {
  const { catalog } = useWidgetCatalog()
  const connected = useWidgetIntegrations().data
  return useMemo(() => {
    const entries = catalog && [...catalog.values()].filter(entry => !entry.preset)
    return provider => {
      const live = connected?.find(item => item.id === provider.extensionId)
      const capabilities = [...new Set([...provider.capabilities, ...live?.capabilities ?? []])]
      const photos = provider.photos || Boolean(live?.photos)
      const fits = entries?.filter(entry => worksWith(entry, { id: provider.extensionId, title: provider.title, icon: null, iconUrl: null, capabilities, photos }))
        .sort((first, second) => Number(!first.extension) - Number(!second.extension) || place(first) - place(second))
      const own = fits?.filter(entry => entry.extension).map(entry => entry.manifest) ?? []
      return { kinds: kindsWith([...capabilities, ...inputsOf(own)], photos), widgets: fits?.map(entry => entry.manifest) }
    }
  }, [catalog, connected])
}

/** A device's own widget shows more of an integration than one for any switch or sensor. */
function place({ manifest }: CatalogEntry) {
  if (isPhotoWidget(manifest)) return 0
  const { id } = kindOf(inputsOf([manifest]))
  return id === "climate" ? 0 : id === "switches" || id === "sensors" ? 2 : 1
}

/** What an extension that isn't installed yet would bring, from its release. */
export const offerOf = (manifest: V1ExtensionManifest, widgets: WidgetManifest[] | undefined): Offer => ({
  kinds: kindsWith([...manifest.runtime?.calendar ? ["calendar.events.v1"] : [], ...inputsOf(widgets ?? [])], Boolean(manifest.runtime?.photos)), widgets,
})

/** What connecting asks for, in a word or two. */
export function asksFor({ signsInAtAddress, apiKey, token, address, settings }: Pick<IntegrationProvider, "signsInAtAddress" | "apiKey" | "token" | "address"> & { settings: readonly V1ExtensionConnectionSetting[] }) {
  if (signsInAtAddress) return "Sign-in"
  // An optional key is added later, on the Settings tab.
  if (apiKey && settings.find(setting => setting.key === apiKey.setting)?.required !== false) return "API key"
  if (token) return "Token"
  const required = neededSettings(settings, {})
  const secret = required.find(setting => setting.secret && connectionSettingType(setting) !== "addresses")
  if (secret) return secret.label
  if (required.some(setting => connectionSettingType(setting) === "addresses")) return "A link"
  if (address || required.some(setting => connectionSettingType(setting) === "address")) return "Address"
  return required.find(setting => connectionSettingType(setting) === "text")?.label ?? "Nothing"
}

export const manifestAsksFor = ({ connection, runtime }: V1ExtensionManifest) => runtime?.oauth ? "Sign-in"
  : asksFor({ signsInAtAddress: false, apiKey: connection?.apiKey ? { setting: connection.apiKey.setting, create: null } : null, token: null, address: null, settings: connection?.settings ?? [] })
