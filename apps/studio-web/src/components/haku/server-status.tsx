import { Badge } from "@/components/ui/badge"

export type ServerStatus = "online" | "offline" | "checking"

const copy: Record<ServerStatus, { text: string; tone: "success" | "danger" | "neutral"; description: string }> = {
  online: { text: "Server online", tone: "success", description: "Haku is ready." },
  offline: { text: "Server offline", tone: "danger", description: "Haku isn’t responding. Changes can’t be saved until it’s back." },
  checking: { text: "Checking", tone: "neutral", description: "Checking whether Haku is ready." },
}

/** The top bar's server status badge, from GET /health/ready. */
export function ServerStatusBadge({ status }: { status: ServerStatus }) {
  const { text, tone, description } = copy[status]
  return (
    <Badge tone={tone} allowLong role="status" title={description} aria-label={`${text}. ${description}`}>
      {text}
    </Badge>
  )
}
