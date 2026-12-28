import type { V1ExtensionManifest, V1WidgetIntegration } from '@haku/contracts'
import type { Pool } from 'pg'
import { extensionIconUrl } from '../extensions/icons.ts'
import { managedIntegrationSql, offersPhotosSql, providerOf } from '../integrations/providers.ts'

/** The connected integrations and what each can feed a widget, so Studio's Add widgets picker can group by them. */
export async function listWidgetIntegrations(pool: Pool): Promise<V1WidgetIntegration[]> {
  const { rows } = await pool.query<Pick<V1WidgetIntegration, 'id' | 'capabilities' | 'photos' | 'connections'> & { kind: string; manifest: V1ExtensionManifest | null }>(`
    SELECT COALESCE(extension.id::text, integration.kind) AS id, integration.kind, release.manifest,
      ${offersPhotosSql} AND release.manifest #> '{runtime,photos}' IS NOT NULL AS photos,
      array_agg(DISTINCT integration.id) AS connections,
      COALESCE(array_agg(DISTINCT capability.name ORDER BY capability.name) FILTER (WHERE capability.name IS NOT NULL), '{}') AS capabilities
    FROM haku_v1.integrations AS integration
    LEFT JOIN haku_v1.extensions AS extension ON extension.id = integration.extension_id
    LEFT JOIN haku_v1.extension_releases AS release ON release.extension_id = extension.id AND release.version = extension.active_version
    LEFT JOIN haku_v1.resources AS resource ON resource.integration_id = integration.id
      AND resource.retired_at IS NULL AND resource.enablement_id IS NOT NULL
    LEFT JOIN LATERAL unnest(resource.capabilities) AS capability (name) ON true
    WHERE integration.enabled AND integration.retired_at IS NULL AND ${managedIntegrationSql('integration')}
    GROUP BY extension.id, integration.kind, release.manifest
  `)
  return rows.map(({ kind, manifest, ...row }) => ({
    ...row, title: manifest?.title ?? providerOf(kind).title, icon: manifest?.icon ?? null,
    iconUrl: manifest && extensionIconUrl(manifest),
  }))
    .sort((a, b) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id))
}
