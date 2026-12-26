import { Copy01Icon as CopyIcon } from "@hugeicons/core-free-icons"
import { StudioIcon } from "@/components/haku/icon"
import type { RefObject } from "react"
import { Button } from "@/components/ui/button"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"

/** Copies text no field shows. Over plain HTTP browsers have no clipboard API, so it goes through a hidden field. */
export async function copyText(value: string) {
  try {
    if (window.isSecureContext && navigator.clipboard) {
      await navigator.clipboard.writeText(value)
      return true
    }
  } catch {
    // Continue with selection-based copy.
  }
  const focused = document.activeElement
  const field = document.createElement("textarea")
  field.value = value
  field.readOnly = true
  field.className = "sr-only"
  // An open dialog keeps focus inside itself.
  ;(focused?.closest("[role=dialog]") ?? document.body).append(field)
  field.select()
  try {
    return document.execCommand("copy")
  } catch {
    return false
  } finally {
    field.remove()
    if (focused instanceof HTMLElement) focused.focus()
  }
}

export async function copyFieldValue(value: string, input: RefObject<HTMLInputElement | null>) {
  try {
    if (window.isSecureContext && navigator.clipboard) {
      await navigator.clipboard.writeText(value)
      return true
    }
  } catch {
    // Continue with selection-based copy on LAN or when clipboard access is denied.
  }

  const field = input.current
  if (!field || field.closest("[data-ending-style]")) return false
  field.focus()
  field.select()
  try {
    return document.execCommand("copy")
  } catch {
    return false
  }
}

export function CopyField({ value, label, input, onCopy }: {
  value: string
  label: string
  input: RefObject<HTMLInputElement | null>
  onCopy: () => void
}) {
  return (
    <InputGroup>
      <InputGroupInput
        ref={input}
        value={value}
        readOnly
        aria-label={label}
        className="[&_input]:truncate [&_input]:font-mono"
        onFocus={event => event.currentTarget.select()}
      />
      <InputGroupAddon align="inline-end">
        <Button type="button" variant="ghost" size="icon-xs" aria-label={`Copy ${label.toLowerCase()}`} onClick={onCopy}>
          <StudioIcon icon={CopyIcon} aria-hidden />
        </Button>
      </InputGroupAddon>
    </InputGroup>
  )
}
