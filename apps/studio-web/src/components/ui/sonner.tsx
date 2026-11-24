import { Toaster as Sonner, type ToasterProps } from "sonner"
import { HugeiconsIcon } from "@hugeicons/react"
import {
  Alert02Icon,
  CheckmarkCircle02Icon,
  InformationCircleIcon,
  Loading03Icon,
  MultiplicationSignCircleIcon,
} from "@hugeicons/core-free-icons"

import { useTheme } from "@/theme/theme"

// Haku DS · Studio / Toast: Success, Info, Danger, with an optional action (for example Undo) and close.
const Toaster = ({ ...props }: ToasterProps) => {
  const { theme } = useTheme()

  return (
    <Sonner
      theme={theme}
      className="toaster group"
      closeButton
      icons={{
        success: <HugeiconsIcon icon={CheckmarkCircle02Icon} strokeWidth={1.5} className="size-4 text-status-success" />,
        info: <HugeiconsIcon icon={InformationCircleIcon} strokeWidth={1.5} className="size-4 text-status-info" />,
        warning: <HugeiconsIcon icon={Alert02Icon} strokeWidth={1.5} className="size-4 text-status-warning" />,
        error: <HugeiconsIcon icon={MultiplicationSignCircleIcon} strokeWidth={1.5} className="size-4 text-status-danger" />,
        loading: <HugeiconsIcon icon={Loading03Icon} strokeWidth={1.5} className="size-4 animate-spin motion-reduce:animate-none" />,
      }}
      style={
        {
          "--normal-bg": "var(--haku-surface-overlay)",
          "--normal-text": "var(--haku-text-primary)",
          "--normal-border": "var(--haku-border-default)",
          "--border-radius": "var(--haku-radius-panel)",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: "font-sans text-studio-body shadow-overlay",
          description: "text-text-secondary",
          actionButton: "rounded-md! bg-accent-solid! text-text-on-accent! focus-ring",
          cancelButton: "rounded-md! bg-surface-raised! text-text-primary! focus-ring",
          closeButton: "bg-surface-overlay! border-border-default! text-text-secondary! focus-ring",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
