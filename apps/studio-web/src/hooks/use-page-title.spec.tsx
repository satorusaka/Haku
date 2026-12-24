import { render } from "@testing-library/react"
import { expect, it } from "vitest"
import { usePageTitle } from "./use-page-title"

function Page({ parts }: { parts: (string | undefined)[] }) {
  usePageTitle(...parts)
  return null
}

it("names the tab after the page, then its section, then Studio", () => {
  const { rerender } = render(<Page parts={["Kitchen", "Displays"]} />)
  expect(document.title).toBe("Kitchen · Displays · Haku Studio")
  rerender(<Page parts={["Hallway", undefined]} />)
  expect(document.title).toBe("Hallway · Haku Studio")
  rerender(<Page parts={[]} />)
  expect(document.title).toBe("Haku Studio")
})
