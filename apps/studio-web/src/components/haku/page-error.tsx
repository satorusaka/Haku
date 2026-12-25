import { Alert02Icon, ReloadIcon } from "@hugeicons/core-free-icons"
import { Component, type ErrorInfo, type ReactNode } from "react"
import { EmptyState } from "@/components/haku/empty-state"
import { StudioIcon } from "@/components/haku/icon"
import { Button } from "@/components/ui/button"

/**
 * Keeps a page that failed inside its own area. The usual cause is a tab left open across a Haku update, whose code
 * files are gone; reloading gets the new ones. Moving to another page (`resetKey`) clears it.
 */
export class PageErrorBoundary extends Component<{ resetKey: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error(error, info.componentStack) }
  componentDidUpdate(previous: { resetKey: string }) {
    if (this.state.failed && previous.resetKey !== this.props.resetKey) this.setState({ failed: false })
  }
  render() {
    if (!this.state.failed) return this.props.children
    return <div role="alert"><EmptyState icon={<StudioIcon icon={Alert02Icon} />} title="Couldn’t open this page"
      action={<Button variant="outline" onClick={() => window.location.reload()}><StudioIcon icon={ReloadIcon} />Reload</Button>} /></div>
  }
}
