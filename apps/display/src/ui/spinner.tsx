import { SpinnerIcon } from "./icons";
import type React from "react";
import { cn } from "./utils";

export function Spinner({
  className,
  ...props
}: React.ComponentProps<typeof SpinnerIcon>): React.ReactElement {
  return (
    <SpinnerIcon
      aria-label="Loading"
      aria-hidden={false}
      className={cn("animate-spin", className)}
      role="status"
      {...props}
    />
  );
}
