import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

/** One titled part of the narrow column on an integration's page. */
export const SideSection = ({ title, children }: { title: string; children: ReactNode }) => <section aria-label={title} className="border-b border-haku-divider-subtle px-4 py-6 last:border-b-0 sm:px-6">
  <h2 className="mb-3 text-sm font-medium">{title}</h2>{children}
</section>

export const Facts = ({ children }: { children: ReactNode }) => <dl className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-3 gap-y-2.5 text-sm">{children}</dl>
export const Fact = ({ label, mono, children }: { label: string; mono?: boolean; children: ReactNode }) => <div className="contents">
  <dt className="text-haku-secondary">{label}</dt><dd className={cn("min-w-0 wrap-anywhere", mono && "font-mono text-xs leading-5")}>{children}</dd>
</div>

/** One titled part of the wide column. */
export const MainSection = ({ title, detail, action, children }: { title: string; detail?: string; action?: ReactNode; children?: ReactNode }) => <section aria-label={title} className="px-4 py-7 sm:px-6 lg:px-10">
  <SectionHeading title={title} detail={detail} action={action} />{children}
</section>
export const SectionHeading = ({ title, detail, action }: { title: string; detail?: string; action?: ReactNode }) => <div className="flex min-h-9 flex-wrap items-center gap-x-3 gap-y-1">
  <h2 className="text-lg leading-6 font-medium">{title}</h2>
  {detail && <span className="text-sm text-haku-secondary">{detail}</span>}
  {action && <span className="ms-auto">{action}</span>}
</div>
