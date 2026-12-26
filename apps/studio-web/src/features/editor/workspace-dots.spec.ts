import { expect, it } from "vitest"
import { dotsTransform } from "./workspace-dots"

it("moves the dots with the canvas by less than one step, so they stay in place without being drawn again", () => {
  expect(dotsTransform({ x: 0, y: 0, zoom: 1 })).toBe("translate(0px, 0px)")
  expect(dotsTransform({ x: 5, y: 12, zoom: 1 })).toBe("translate(5px, 12px)")
  // 16 px apart at 100%, 8 px at 50%: 100 is 4 past a dot and 20 is 4 past one.
  expect(dotsTransform({ x: 100, y: -3, zoom: 1 })).toBe("translate(4px, 13px)")
  expect(dotsTransform({ x: 20, y: -4, zoom: 0.5 })).toBe("translate(4px, 4px)")
})
