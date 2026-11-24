import { useState } from 'react'
import { ViewIcon, ViewOffIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { cn } from 'cn'
import { Button } from '@studio/components/ui/button'
import { Input } from '@studio/components/ui/input'
import type { ComponentProps } from 'react'

export function SecretInput({ className, disabled, ...props }: Omit<ComponentProps<typeof Input>, 'type'>) {
  const [visible, setVisible] = useState(false)

  return (
    <div className="relative">
      <Input {...props} disabled={disabled} type={visible ? 'text' : 'password'} className={cn('pr-10', className)} />
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="absolute inset-y-0 right-0.5 my-auto"
        disabled={disabled}
        aria-label="Show secret"
        aria-pressed={visible}
        onClick={() => setVisible(!visible)}
      >
        <HugeiconsIcon icon={visible ? ViewOffIcon : ViewIcon} size={16} aria-hidden="true" />
      </Button>
    </div>
  )
}
