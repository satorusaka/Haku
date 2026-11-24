import { useRef } from "react"
import { toast } from "sonner"
import { Copy01Icon } from "@hugeicons/core-free-icons"

import { Icon } from "@/components/icon"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

type CopyFieldProps = {
  value: string
  /** What is being copied, for the field and button names ("pairing link"). */
  name: string
  /** Toast shown after copying. */
  copiedMessage?: string
  id?: string
  className?: string
}

async function copyText(value: string, input: HTMLInputElement | null) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(value)
      return true
    }
  } catch {
    // Fall through to the selection-based copy below.
  }
  // Plain-HTTP LAN installs have no Clipboard API; copy the selected field instead.
  if (input) {
    input.focus()
    input.select()
    try {
      return document.execCommand("copy")
    } catch {
      return false
    }
  }
  return false
}

/** Haku DS · Studio / Copy field: mono read-only value with a copy button; toast on copy. */
export function CopyField({ value, name, copiedMessage, id, className }: CopyFieldProps) {
  const input = useRef<HTMLInputElement>(null)
  const label = name.charAt(0).toUpperCase() + name.slice(1)

  async function copy() {
    if (await copyText(value, input.current)) {
      toast.success(copiedMessage ?? `${label} copied.`)
    } else {
      input.current?.select()
      toast.info(`Couldn’t copy automatically. The ${name} is selected: press ⌘C or Ctrl+C.`)
    }
  }

  return (
    <InputGroup className={cn("bg-control-field", className)}>
      <InputGroupInput
        ref={input}
        id={id}
        value={value}
        readOnly
        aria-label={label}
        className="truncate font-mono text-studio-code"
        onFocus={event => event.currentTarget.select()}
      />
      <InputGroupAddon align="inline-end">
        <Tooltip>
          <TooltipTrigger render={<InputGroupButton size="icon-xs" aria-label={`Copy ${name}`} onClick={copy} />}>
            <Icon icon={Copy01Icon} />
          </TooltipTrigger>
          <TooltipContent>Copy {name}</TooltipContent>
        </Tooltip>
      </InputGroupAddon>
    </InputGroup>
  )
}
