import type { V1IntegrationReplacementPlan } from "@haku/contracts"
import { expect, it } from "vitest"
import { usedBy } from "./replacement-choices"

const plan = (widgets: number, photoDisplays: number) => ({
  resources: [], candidates: [], photoDisplays,
  displays: widgets ? [{ id: "one", name: "Kitchen", published: true, unpublishedEdits: false, widgets: Array.from({ length: widgets }, () => []) }] : [],
}) as V1IntegrationReplacementPlan

it("counts the displays that show a connection's photos (HAK-545)", () => {
  expect(usedBy(plan(0, 0))).toBeNull()
  expect(usedBy(plan(0, 1))).toBe("Photos on 1 display")
  expect(usedBy(plan(2, 0))).toBe("2 widgets on 1 display")
  expect(usedBy(plan(2, 3))).toBe("2 widgets on 1 display, photos on 3 displays")
})
