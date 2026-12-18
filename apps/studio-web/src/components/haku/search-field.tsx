import type { ComponentProps, ReactNode, Ref } from "react"
import { Search01Icon as SearchIcon } from "@hugeicons/core-free-icons"
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group"
import { Kbd } from "@/components/ui/kbd"
import { StudioIcon } from "./icon"

/**
 * Studio's search box: a coss Input Group with the search icon as its leading addon, and an optional keyboard
 * shortcut shown at the end. The label is the placeholder and the accessible name.
 */
export function SearchField({ label, value, onSearch, inputRef, shortcut, className, ...input }: {
  label: string
  value: string
  onSearch: (value: string) => void
  inputRef?: Ref<HTMLInputElement>
  /** A hint such as "⌘K", shown from wide screens up. */
  shortcut?: ReactNode
  className?: string
} & Pick<ComponentProps<"input">, "aria-keyshortcuts" | "autoFocus">) {
  return <InputGroup className={className}>
    <InputGroupAddon><StudioIcon icon={SearchIcon} aria-hidden /></InputGroupAddon>
    <InputGroupInput ref={inputRef} type="search" aria-label={label} placeholder={label} value={value}
      onChange={event => onSearch(event.currentTarget.value)} {...input} />
    {shortcut && <InputGroupAddon align="inline-end" className="max-lg:hidden"><Kbd>{shortcut}</Kbd></InputGroupAddon>}
  </InputGroup>
}
