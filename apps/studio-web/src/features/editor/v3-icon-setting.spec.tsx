// A v3 icon node drawn from an icon setting (HAK-305): the Owner's pick, the default, and nothing for a bad name.
import { cleanup, render } from "@testing-library/react"
import { afterEach, describe, expect, it } from "vitest"
import { bundledIcons } from "@haku/renderer-react"
import { WidgetV3 } from "@haku/renderer-react/v3"
import builtins from "../../../../server/src/v1/modules/widgets/v3-builtins.json"
import type { V3Manifest } from "@haku/contracts/v3"

Element.prototype.getAnimations ??= () => []
afterEach(cleanup)

const readout = (builtins as unknown as V3Manifest[]).find(item => item.key === "haku.readout")!
const drawn = (settings: Record<string, unknown>) => {
  const { container } = render(<WidgetV3 manifest={readout} footprint="2x1" resources={{}} settings={settings} />)
  return [...container.querySelectorAll("svg path")].map(path => path.getAttribute("d"))
}

describe("v3 icon setting", () => {
  it("draws the picked icon, falls back to the default, and draws nothing for a name that isn't an icon", () => {
    expect(drawn({ icon: "mode_fan" })).toEqual(bundledIcons.mode_fan.regular)
    expect(drawn({})).toEqual(bundledIcons.device_thermostat.regular)
    expect(drawn({ icon: "not-an-icon" })).toEqual([])
  })
})
