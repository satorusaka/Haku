import { describe, expect, it } from "vitest"
import type { V3Manifest } from "@haku/contracts/v3"
import builtins from "../../../../server/src/v1/modules/widgets/v3-builtins.json"
import { choiceSizeNote } from "./choice-size-note"

describe("choiceSizeNote", () => {
  // A chart scale's `fixed.when` is a setting ref, not a list of conditions; walking into it crashed Studio on add.
  it("reads every built-in at every size without throwing", () => {
    for (const manifest of builtins as unknown as V3Manifest[]) {
      for (const [cols, rows] of [[1, 1], [2, 1], [2, 2], [4, 1], [4, 2], [4, 4]]) {
        expect(() => choiceSizeNote({ manifest, cols: cols!, rows: rows!, settings: {}, reports: null })).not.toThrow()
      }
    }
  })
})
