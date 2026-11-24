import { render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import jsQR from "jsqr"
import { MemoryRouter } from "react-router"
import { toast } from "sonner"
import { encode } from "uqr"
import { afterEach, describe, expect, it, vi } from "vitest"

import { CopyField } from "@/components/haku/copy-field"
import { EmptyState } from "@/components/haku/empty-state"
import { KeyValueList, KeyValueRow } from "@/components/haku/key-value"
import { MobileListRow } from "@/components/haku/mobile-list-row"
import { PageHeader } from "@/components/haku/page-header"
import { QrCode } from "@/components/haku/qr-code"
import { Badge } from "@/components/ui/badge"
import { TooltipProvider } from "@/components/ui/tooltip"

const pairingUrl = "https://haku.example/display/0f8e2c1a-7d4b-4e55-9a77-3f1c2b9d6e10#pair=7Q4M-NV2K-81XD-QF6T"

/** Rasterises a uqr matrix (true = dark) to RGBA at 4 px per module, the way a camera would see it. */
function rasterise(data: boolean[][], scale = 4) {
  const size = data.length * scale
  const pixels = new Uint8ClampedArray(size * size * 4)
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const dark = data[Math.floor(y / scale)]![Math.floor(x / scale)]
      const i = (y * size + x) * 4
      pixels[i] = pixels[i + 1] = pixels[i + 2] = dark ? 5 : 255
      pixels[i + 3] = 255
    }
  return { pixels, size }
}

afterEach(() => vi.restoreAllMocks())

describe("QrCode", () => {
  it("encodes the full pairing URL so a camera decodes it exactly", () => {
    const qr = encode(pairingUrl, { ecc: "M", border: 4 })
    const { pixels, size } = rasterise(qr.data)
    expect(jsQR(pixels, size, size)?.data).toBe(pairingUrl)
  })

  it("draws one square per dark module as accessible SVG", () => {
    render(<QrCode value={pairingUrl} label="QR code for the pairing link" />)
    const svg = screen.getByRole("img", { name: "QR code for the pairing link" })
    const dark = encode(pairingUrl, { ecc: "M", border: 4 }).data.flat().filter(Boolean).length
    expect(svg.querySelector("path")?.getAttribute("d")?.match(/M/g)?.length).toBe(dark)
    expect(svg.getAttribute("shape-rendering")).toBe("crispEdges")
  })
})

describe("long values", () => {
  const long = "Kitchen panel above the coffee machine next to the window that faces the garden"

  it("truncates key-value labels and values on one line", () => {
    render(
      <KeyValueList>
        <KeyValueRow label={long}>{long}</KeyValueRow>
      </KeyValueList>
    )
    const [label, value] = screen.getAllByText(long)
    expect(label!.className).toContain("truncate")
    expect(value!.className).toMatch(/truncate.*whitespace-nowrap|whitespace-nowrap.*truncate/)
  })

  it("gives page titles at most two lines", () => {
    render(<PageHeader title={long} />)
    expect(screen.getByRole("heading", { level: 1 }).className).toContain("line-clamp-2")
  })

  it("truncates mobile list rows", () => {
    render(
      <MemoryRouter>
        <ul>
          <MobileListRow title={long} meta={long} to="/displays/1" />
        </ul>
      </MemoryRouter>
    )
    for (const el of screen.getAllByText(long)) expect(el.className).toContain("truncate")
  })

  it("warns in dev when badge text is longer than 12 characters", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
    render(<Badge>Waiting for state</Badge>)
    expect(warn).toHaveBeenCalledOnce()
  })
})

describe("EmptyState", () => {
  it("announces load errors and keeps one action", () => {
    render(<EmptyState variant="error" title="Couldn’t load displays" description="Haku didn’t respond. Nothing was lost." action={<button>Try again</button>} />)
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn’t load displays")
    expect(screen.getAllByRole("button")).toHaveLength(1)
  })
})

describe("CopyField", () => {
  it("copies the value and confirms with a toast", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true })
    Object.defineProperty(window, "isSecureContext", { value: true, configurable: true })
    const success = vi.spyOn(toast, "success")
    render(
      <TooltipProvider>
        <CopyField value={pairingUrl} name="pairing link" />
      </TooltipProvider>
    )
    await userEvent.click(screen.getByRole("button", { name: "Copy pairing link" }))
    expect(writeText).toHaveBeenCalledWith(pairingUrl)
    await waitFor(() => expect(success).toHaveBeenCalledWith("Pairing link copied."))
  })

  it("selects the value and says how to copy when the Clipboard API is unavailable", async () => {
    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true })
    document.execCommand = vi.fn().mockReturnValue(false)
    const info = vi.spyOn(toast, "info")
    render(
      <TooltipProvider>
        <CopyField value={pairingUrl} name="pairing link" />
      </TooltipProvider>
    )
    await userEvent.click(screen.getByRole("button", { name: "Copy pairing link" }))
    await waitFor(() => expect(info).toHaveBeenCalled())
    expect(info.mock.calls[0]![0]).toContain("is selected")
  })
})
