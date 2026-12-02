import { CircleNotchIcon as LoadingIcon } from "@phosphor-icons/react";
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
