import { Children, Fragment, type ReactNode } from "react"
import { Separator } from "@/components/ui/separator"
import { cn } from "@/lib/utils"

/**
 * An inspector's sections, top to bottom, with a separator between each pair that runs the inspector's full width
 * (through its 20px padding). Sections left out (null or false) take no separator.
 */
export function InspectorSections({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn("grid grid-cols-1 gap-5 text-sm", className)}>
    {Children.toArray(children).map((section, index) => <Fragment key={index}>
      {index > 0 && <Separator className="-mx-5 bg-haku-divider-subtle data-[orientation=horizontal]:w-auto" />}
      {section}
    </Fragment>)}
  </div>
}
