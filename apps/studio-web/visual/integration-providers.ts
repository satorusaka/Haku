// What the server describes for Add integration and a connection's pages (GET /integration-providers).
type Installed = { id: string; manifest: { title: string; id: string; repository?: string; description?: string; icon?: string
  connection?: { settings?: unknown[]; household?: boolean; apiKey?: { setting: string; create?: object } }; runtime?: { local?: unknown[]; actions?: boolean; photos?: object } } }

export const homeAssistantId = "0f8e2c1a-7d4b-4e55-9a77-3f1c2b9d6e20"
const homeAssistant = {
  id: homeAssistantId, kind: "extension", extensionId: homeAssistantId, title: "Home Assistant",
  description: "Lights, climate, media, sensors and calendars from your Home Assistant server.", icon: "home", iconUrl: "/api/v1/extensions/icon?home-assistant", builtIn: true, credit: null, guide: null,
  endpoint: null, address: { placeholder: "http://192.168.1.20:8123" }, signsInAtAddress: true,
  token: { label: "Long-lived access token", help: "Create one under Security in your Home Assistant profile." },
  apiKey: null, settings: [] as unknown[], testableSettings: [], controls: true, household: false,
  capabilities: ["light.power.v1", "climate.control.v1", "media.playback.v1", "sensor.number.v1", "calendar.events.v1", "weather.forecast.v1"], photos: false,
}

export const integrationProviders = (installed: unknown[] = [], homeAssistantConnections = 0, settings: readonly unknown[] = []) => ({ items: [
  { ...homeAssistant, settings, connections: homeAssistantConnections },
  ...(installed as Installed[]).filter(item => item.manifest.runtime).map(({ id, manifest }) => ({
    id, kind: "extension", extensionId: id, title: manifest.title, description: manifest.description ?? null, icon: manifest.icon ?? null, iconUrl: null, builtIn: false, credit: null,
    guide: manifest.repository ? `https://github.com/${manifest.repository}#set-it-up` : null,
    connections: 0, endpoint: `haku-runtime://${manifest.id}`, address: null, signsInAtAddress: false, token: null,
    apiKey: manifest.connection?.apiKey ? { setting: manifest.connection.apiKey.setting, create: manifest.connection.apiKey.create && { scheme: "http", ...manifest.connection.apiKey.create } } : null,
    settings: manifest.connection?.settings ?? [],
    testableSettings: (manifest.runtime?.local ?? []).map(device => (device as { setting: string }).setting),
    controls: manifest.runtime?.actions !== false, household: Boolean(manifest.connection?.household), capabilities: [], photos: Boolean(manifest.runtime?.photos),
  })),
] })
