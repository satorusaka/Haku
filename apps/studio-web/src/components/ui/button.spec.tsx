import { render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { describe, expect, it, vi } from "vitest"

import { Button } from "@/components/ui/button"

describe("Button", () => {
  it("defaults to Primary M", () => {
    render(<Button>Create display</Button>)
    const button = screen.getByRole("button", { name: "Create display" })
    expect(button.className).toContain("bg-accent-solid")
    expect(button.className).toContain("h-8")
  })

  it("keeps the label for width and blocks presses while loading", async () => {
    const onClick = vi.fn()
    render(<Button loading onClick={onClick}>Create display</Button>)
    const button = screen.getByRole("button", { name: "Create display" })
    expect(button).toHaveAttribute("aria-busy", "true")
    await userEvent.click(button)
    expect(onClick).not.toHaveBeenCalled()
  })

  it("uses the Haku focus recipe instead of shadcn's ring", () => {
    render(<Button variant="danger">Revoke pairing</Button>)
    const className = screen.getByRole("button").className
    expect(className).toContain("focus-ring")
    expect(className).not.toMatch(/focus-visible:ring/)
  })
})
