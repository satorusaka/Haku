import { Link } from "react-router"
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbSeparator } from "@/components/ui/breadcrumb"
import { cn } from "@/lib/utils"

/** The one-step breadcrumb above a detail page's title on phones: the parent page, then a slash. Built on coss Breadcrumb. */
export function ParentCrumb({ to, label, className }: { to: string; label: string; className?: string }) {
  return <Breadcrumb aria-label="Breadcrumb" className={cn("mb-2", className)}>
    <BreadcrumbList className="gap-2 text-xs text-haku-secondary sm:gap-2">
      <BreadcrumbItem><BreadcrumbLink render={<Link to={to} />} className="hover:underline">{label}</BreadcrumbLink></BreadcrumbItem>
      <BreadcrumbSeparator>/</BreadcrumbSeparator>
    </BreadcrumbList>
  </Breadcrumb>
}
