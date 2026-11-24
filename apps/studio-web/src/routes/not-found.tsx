import { Link } from "react-router"

import { EmptyState } from "@/components/haku/empty-state"
import { Button } from "@/components/ui/button"

export function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center bg-surface-canvas px-4">
      <EmptyState
        variant="no-results"
        title="This page doesn’t exist"
        description="Check the address, or go back to Displays."
        action={
          <Button variant="secondary" render={<Link to="/displays" />} nativeButton={false}>
            Go to Displays
          </Button>
        }
      />
    </main>
  )
}
