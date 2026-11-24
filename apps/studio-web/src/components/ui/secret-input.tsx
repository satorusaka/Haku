import * as React from "react"
import { ViewIcon, ViewOffSlashIcon } from "@hugeicons/core-free-icons"

import { Icon } from "@/components/icon"
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group"

type SecretInputProps = Omit<React.ComponentProps<"input">, "type" | "defaultValue"> & {
  /** "current-password" for sign-in, "new-password" when creating or replacing a secret. */
  autoComplete?: "current-password" | "new-password" | "off"
  /** What the secret is, for the reveal button's name ("Show password"). */
  secretName?: string
}

/**
 * Haku DS · Studio / Secret input: Hidden, Shown, Focus.
 * Never pre-fill a saved secret: there is deliberately no defaultValue.
 */
function SecretInput({ autoComplete = "current-password", secretName = "password", disabled, ...props }: SecretInputProps) {
  const [shown, setShown] = React.useState(false)
  return (
    <InputGroup data-disabled={disabled || undefined}>
      <InputGroupInput
        type={shown ? "text" : "password"}
        autoComplete={autoComplete}
        spellCheck={false}
        autoCapitalize="off"
        disabled={disabled}
        {...props}
      />
      <InputGroupAddon align="inline-end">
        <InputGroupButton
          size="icon-xs"
          aria-label={`${shown ? "Hide" : "Show"} ${secretName}`}
          aria-pressed={shown}
          disabled={disabled}
          onClick={() => setShown(value => !value)}
        >
          <Icon icon={shown ? ViewOffSlashIcon : ViewIcon} />
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  )
}

export { SecretInput }
