// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join, relative } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"

const src = fileURLToPath(new URL("../src", import.meta.url))

const rules: Array<[string, RegExp]> = [
  ["hex colour", /#[0-9a-fA-F]{3,8}\b/],
  ["colour function", /\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb|color-mix)\(/],
  ["named colour class", /\b(?:bg|text|border|ring|fill|stroke|outline|divide|from|via|to|shadow|decoration|caret|accent|placeholder)-(?:white|black)\b/],
  [
    "raw palette class",
    /\b(?:bg|text|border|ring|fill|stroke|outline|divide|from|via|to|shadow|decoration|caret|accent|placeholder)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b/,
  ],
  ["dark: variant (themes come from the tokens)", /(?:^|[\s"'`])dark:[\w\[]/],
  ["arbitrary colour value", /\b(?:bg|text|border|ring|fill|stroke|outline|from|via|to|decoration|caret|accent)-\[(?:#|rgb|hsl|oklch|color:)/],
]

function files(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return files(path)
    return /\.(tsx?|css)$/.test(name) ? [path] : []
  })
}

describe("semantic tokens only", () => {
  for (const file of files(src)) {
    it(`${relative(src, file)} uses no literal colours or raw palette classes`, () => {
      const lines = readFileSync(file, "utf8").split("\n")
      const problems = lines.flatMap((line, index) =>
        rules.filter(([, pattern]) => pattern.test(line)).map(([rule]) => `${index + 1}: ${rule}: ${line.trim()}`)
      )
      expect(problems).toEqual([])
    })
  }

  it("catches a planted hex colour", () => {
    expect(rules.some(([, pattern]) => pattern.test('<div className="bg-[#ff0000]" />'))).toBe(true)
    expect(rules.some(([, pattern]) => pattern.test('<div className="text-zinc-500" />'))).toBe(true)
    expect(rules.some(([, pattern]) => pattern.test('<div className="bg-surface-panel" />'))).toBe(false)
  })
})
