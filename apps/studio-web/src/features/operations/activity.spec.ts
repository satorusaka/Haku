import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { expect, it } from "vitest"
import { actionLabels } from "./activity"

it("names every action the server records", () => {
  const source = readFileSync(resolve(import.meta.dirname, "../../../../server/src/v1/modules/operations/audit.ts"), "utf8")
  const start = source.indexOf("type Action =")
  const union = source.slice(start, source.indexOf("\n\n", start))
  const actions = [...union.matchAll(/'([a-z.-]+)'/g)].map(match => match[1]!)
  expect(actions).toContain("display.request")
  expect(actions.filter(action => !Object.hasOwn(actionLabels, action))).toEqual([])
})
