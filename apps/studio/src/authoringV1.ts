import { api, apiV1, RequestError } from '@haku/browser'
import {
  builtinLight, draftConfigSchema, v1ConfigurationSchema, v1DisplayDraftSchema, v1DisplayPageSchema,
  v1DisplayRevisionSchema, v1DisplaySummarySchema, v1InstalledWidgetPageSchema, v1IntegrationPageSchema, v1IntegrationSchema, v1IntegrationWriteImpactPageSchema,
  v1PairingPageSchema, v1PairLinkSchema, v1ResourcePageSchema, v1SpacePageSchema,
} from '@haku/contracts'
import type { DisplayDraft, DisplaySummary, DraftConfig, Resource, V1Configuration } from '@haku/contracts'

type Integration = ReturnType<typeof v1IntegrationSchema.parse>
export type AuthoringResource = Resource & Pick<ReturnType<typeof v1ResourcePageSchema.parse>['items'][number], 'allowDeviceControl' | 'availability'>

type Page<T> = { items: T[]; nextCursor: string | null }
type ResponseSchema<T> = { parse(value: unknown): T }

async function list<T>(path: string, schema: ResponseSchema<Page<T>>): Promise<T[]> {
  const rows: T[] = []
  const visited = new Set<string>()
  let cursor: string | null = null
  do {
    const next: Page<T> = await apiV1(path + (cursor ? '?cursor=' + encodeURIComponent(cursor) : ''), schema)
    rows.push(...next.items)
    cursor = next.nextCursor
    if (cursor) {
      if (visited.has(cursor)) throw new RequestError(426, { code: 'INCOMPATIBLE_SERVER', message: 'Reload Studio to update the Haku client.' })
      visited.add(cursor)
    }
  } while (cursor)
  return rows
}

function unsupportedConfiguration(): never {
  throw new RequestError(422, {
    code: 'UNSUPPORTED_WIDGET_LAYOUT', message: 'This layout uses widgets or settings that require the v1 API to edit.',
  })
}

export function studioDraftFromV1(config: V1Configuration, lightDefinitionId: string): DraftConfig {
  const { formatVersion: _formatVersion, pages, ...layout } = config
  const parsed = draftConfigSchema.safeParse({
    ...layout,
    pages: pages.map(page => ({
      id: page.id, title: page.name, background: page.background, layouts: page.layouts,
      widgets: page.widgets.map(widget => {
        if (widget.definitionId !== lightDefinitionId || Object.keys(widget.settings).some(key => key !== 'label')
          || Object.keys(widget.bindings).some(key => key !== 'light')) return unsupportedConfiguration()
        return {
          id: widget.id, definitionId: builtinLight.id,
          settings: { label: widget.settings.label ?? 'Light' }, bindings: { light: widget.bindings.light ?? null },
        }
      }),
    })),
  })
  return parsed.success ? parsed.data : unsupportedConfiguration()
}

export function studioDraftToV1(config: DraftConfig, lightDefinitionId: string): V1Configuration {
  return v1ConfigurationSchema.parse({
    ...config, formatVersion: 1,
    pages: config.pages.map(({ title, widgets, ...page }) => ({
      ...page, name: title,
      widgets: widgets.map(widget => {
        if (widget.definitionId !== builtinLight.id) return unsupportedConfiguration()
        return { ...widget, definitionId: lightDefinitionId }
      }),
    })),
  })
}

function displayPath(id: string) { return '/displays/' + encodeURIComponent(id) }
const spacePath = (id: string) => '/spaces/' + encodeURIComponent(id)

export const authoringV1 = {
  spaces: () => list('/spaces', v1SpacePageSchema),
  async displays(spaceId: string): Promise<DisplaySummary[]> {
    return (await list(spacePath(spaceId) + '/displays', v1DisplayPageSchema)).map(display => ({ ...display, pairingId: null }))
  },
  async createDisplay(spaceId: string, name: string): Promise<DisplaySummary> {
    const created = await apiV1(spacePath(spaceId) + '/displays', v1DisplaySummarySchema, { method: 'POST', body: { name } })
    return { ...created, pairingId: null }
  },
  async lightDefinition() {
    const light = (await list('/widgets', v1InstalledWidgetPageSchema)).find(definition => definition.key === 'haku.light')
    if (!light) throw new RequestError(422, { code: 'WIDGET_UNAVAILABLE', message: 'The bundled Light widget is unavailable.' })
    return light
  },
  async resources(spaceId: string): Promise<AuthoringResource[]> {
    const resources = await list(spacePath(spaceId) + '/resources', v1ResourcePageSchema)
    return resources.filter(resource => resource.availability !== 'retired' && resource.capabilities.includes('light.power.v1'))
      .map(resource => ({ id: resource.id, label: resource.label, capability: 'light.v1', allowDeviceControl: resource.allowDeviceControl, availability: resource.availability }))
  },
  async draft(displayId: string, lightDefinitionId: string): Promise<DisplayDraft> {
    const draft = await apiV1(displayPath(displayId) + '/draft', v1DisplayDraftSchema)
    return {
      version: 1, displayId, draftVersion: draft.version, activeRevisionId: draft.activeRevisionId,
      config: studioDraftFromV1(draft.configuration, lightDefinitionId),
    }
  },
  save: (displayId: string, expectedVersion: number, config: DraftConfig, lightDefinitionId: string) =>
    apiV1(displayPath(displayId) + '/draft', v1DisplayDraftSchema, {
      method: 'PUT', body: { expectedVersion, configuration: studioDraftToV1(config, lightDefinitionId) },
    }),
  publish: (displayId: string, expectedVersion: number, expectedRevisionId: string | null) =>
    apiV1(displayPath(displayId) + '/publications', v1DisplayRevisionSchema, { method: 'POST', body: { expectedVersion, expectedRevisionId } }),
  revision: (displayId: string, revisionId: string) =>
    apiV1(displayPath(displayId) + '/publications/' + encodeURIComponent(revisionId), v1DisplayRevisionSchema),
  activePairing: async (displayId: string) =>
    (await list(displayPath(displayId) + '/pairings', v1PairingPageSchema)).find(pairing => pairing.revokedAt === null),
  async issuePairing(displayId: string) {
    const link = await apiV1(displayPath(displayId) + '/pairing-links', v1PairLinkSchema, { method: 'POST' })
    return { launchUrl: link.launchUrl, url: link.pairingUrl, expiresAt: link.expiresAt }
  },
  revokePairing: (displayId: string, pairingId: string) =>
    api<void>(displayPath(displayId) + '/pairings/' + encodeURIComponent(pairingId), { method: 'DELETE' }),
  integrations: () => list('/integrations', v1IntegrationPageSchema),
  writeImpact: (id: string) => list('/integrations/' + encodeURIComponent(id) + '/write-impact', v1IntegrationWriteImpactPageSchema),
  setWritePolicy: (id: string, allowDeviceControl: boolean) => apiV1(
    '/integrations/' + encodeURIComponent(id) + '/write-policy', v1IntegrationSchema,
    { method: 'PUT', body: { allowDeviceControl } },
  ),
  async homeAssistant(integrations: Integration[]) {
    const integration = integrations.find(item => item.kind === 'home-assistant')
    if (!integration) return { mode: 'home-assistant' as const, status: 'unconfigured' as const, count: 0 }
    const resources = await list('/integrations/' + encodeURIComponent(integration.id) + '/resources', v1ResourcePageSchema)
    const count = resources.filter(resource => resource.availability !== 'retired' && resource.capabilities.includes('light.power.v1')).length
    const status: 'ready' | 'connecting' | 'offline' = integration.status === 'ready' || integration.status === 'connecting'
      ? integration.status : 'offline'
    return { mode: 'home-assistant' as const, status, count, id: integration.id }
  },
  saveHomeAssistant: (endpoint: string, credential: string, id?: string) => apiV1(
    id ? '/integrations/' + encodeURIComponent(id) : '/integrations', v1IntegrationSchema,
    { method: id ? 'PUT' : 'POST', body: { name: 'Home Assistant', kind: 'home-assistant', endpoint, credential } },
  ),
}
