import { LoaderCircleIcon as LoadingIcon } from "@hugeicons/core-free-icons";
import { StudioIcon } from "@/components/haku/icon";
import type React from "react";
import { cn } from "@/lib/utils";

export function Spinner({
  className,
  ...props
}: Omit<React.ComponentProps<typeof StudioIcon>, "icon">): React.ReactElement {
  return (
    <StudioIcon icon={LoadingIcon}
      aria-label="Loading"
      className={cn("animate-spin", className)}
      role="status"
      {...props}
    />
  );
}
