// Device parts on the integration page (ADR-036): each part sits under its device, so a climate unit's modes read as one group.
import { describe, expect, it } from "vitest"
import type { IntegrationResource } from "@/api/client"
import { withParts } from "./integration-state"

const resource = (id: string, label: string, partOf?: string) => ({
  id, integrationId: "i", label, capabilities: ["control.mode.v1"], allowDeviceControl: true, availability: "ready", enabled: true,
  ...(partOf ? { partOf } : {}),
}) as IntegrationResource

describe("withParts", () => {
  it("lists each part right after its device, in the catalog's order", () => {
    const rows = withParts([
      resource("3", "Bedroom AC · Fan mode", "1"), resource("1", "Bedroom AC"), resource("2", "Kitchen light"), resource("4", "Bedroom AC · Mode", "1"),
    ])
    expect(rows.map(row => [row.resource.label, row.part])).toEqual([
      ["Bedroom AC", false], ["Bedroom AC · Fan mode", true], ["Bedroom AC · Mode", true], ["Kitchen light", false],
    ])
  })

  it("keeps a part whose device isn't listed, as a resource of its own", () => {
    expect(withParts([resource("3", "Gone · Fan mode", "9")]).map(row => row.part)).toEqual([false])
  })
})
