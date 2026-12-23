import { expect, test } from "vitest"
import { avatarLetter, avatarPalette } from "./avatar"

test("the letter is the first letter or number of the username", () => {
  expect(avatarLetter("kai")).toBe("K")
  expect(avatarLetter("_élodie")).toBe("É")
  expect(avatarLetter("42home")).toBe("4")
  expect(avatarLetter("美香")).toBe("美")
  expect(avatarLetter("--")).toBe("?")
})

test("a username keeps its gradient, whatever its case", () => {
  expect(avatarPalette("Jimmy")).toBe(avatarPalette("jimmy"))
  expect(avatarPalette(" kai ")).toBe(avatarPalette("kai"))
})

test("usernames spread over the gradients", () => {
  const names = ["jimmy", "mika", "kai", "rosa", "theo", "noor", "alex", "sam", "lena", "max", "ana", "ben", "eva", "leo", "mia", "tom"]
  expect(new Set(names.map(avatarPalette)).size).toBeGreaterThanOrEqual(6)
})
