// The site's controls: Studio's own coss components, plus the coss accordion, which Studio doesn't have yet.
import type { ReactNode } from 'react'
import { Accordion as Base } from '@base-ui/react/accordion'
import { HugeiconsIcon } from '@hugeicons/react'
import { ArrowDown01Icon } from '@hugeicons/core-free-icons'
import { Button, type ButtonProps } from '@/components/ui/button'
import { ChoiceSegments } from '@/components/haku/choice-segments'
import { cn } from '@/lib/utils'
export { Button } from '@/components/ui/button'
export { Slider } from '@/components/ui/slider'
export { Switch } from '@/components/ui/switch'
export { Toggle } from '@/components/ui/toggle'

/** A link that looks like a button. */
export function ButtonLink({ href, children, ...props }: Omit<ButtonProps, 'render'> & { href: string }) {
  return (
    <Button {...props} render={<a href={href} />}>
      {children}
    </Button>
  )
}
export function Seg<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: [T, string][]
  onChange: (value: T) => void
}) {
  return (
    <ChoiceSegments
      aria-label={label}
      value={value}
      size="lg"
      options={options.map(([value, label]) => ({ value, label }))}
      onChange={onChange}
    />
  )
}

export function Accordion(props: Base.Root.Props) {
  return <Base.Root data-slot="accordion" {...props} />
}
export function AccordionItem({ className, ...props }: Base.Item.Props) {
  return <Base.Item className={cn('border-b last:border-b-0', className as string)} data-slot="accordion-item" {...props} />
}
export function AccordionTrigger({ children, ...props }: Base.Trigger.Props) {
  return (
    <Base.Header className="flex">
      <Base.Trigger
        data-slot="accordion-trigger"
        {...props}
        className="flex flex-1 cursor-pointer items-start justify-between gap-4 rounded-md py-4 text-left font-medium text-base outline-none transition-all focus-visible:ring-[3px] focus-visible:ring-ring data-panel-open:*:data-[slot=accordion-indicator]:rotate-180"
      >
        {children}
        <HugeiconsIcon
          icon={ArrowDown01Icon}
          size={18}
          data-slot="accordion-indicator"
          className="pointer-events-none shrink-0 translate-y-0.5 opacity-80 transition-transform duration-200 ease-in-out"
        />
      </Base.Trigger>
    </Base.Header>
  )
}
export function AccordionPanel({ children, ...props }: Base.Panel.Props & { children: ReactNode }) {
  return (
    <Base.Panel
      className="h-(--accordion-panel-height) overflow-hidden text-muted-foreground text-base transition-[height] duration-200 ease-in-out data-ending-style:h-0 data-starting-style:h-0"
      data-slot="accordion-panel"
      {...props}
    >
      <div className="pt-0 pb-4">{children}</div>
    </Base.Panel>
  )
}
