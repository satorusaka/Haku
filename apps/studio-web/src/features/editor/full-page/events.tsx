import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "@/components/ui/select"
import { reactionHint, reactionOptions, type Reaction } from "./reactions"

export type EventKindRow = {
  kind: string; title: string; urgency: "normal" | "critical"
  integration: Reaction; displays: Record<string, Reaction>
}
export type EventDisplay = { id: string; title: string }

function ReactionSelect({ label, value, urgency, role, disabled, onChange }: {
  label: string; value: Reaction; urgency: "normal" | "critical"; role: "owner" | "editor"; disabled?: boolean
  onChange: (reaction: Reaction) => void
}) {
  const options = reactionOptions(urgency, role)
  return <Select items={options} value={value} disabled={disabled} onValueChange={next => { if (next) onChange(next as Reaction) }}>
    <SelectTrigger aria-label={label}><SelectValue /></SelectTrigger>
    <SelectPopup alignItemWithTrigger={false}>{options.map(option =>
      <SelectItem key={option.value} value={option.value} disabled={option.disabled}>{option.label}</SelectItem>)}</SelectPopup>
  </Select>
}

/**
 * Who reacts to what (HAK-264): for each event kind, the integration's reaction, which caps every display's, and each
 * display's own. Used as the integration's Events tab and, per display, in the display's Events list.
 */
export function EventsSection({ kinds, displays, role, onChange, disabled }: {
  kinds: EventKindRow[]; displays: EventDisplay[]; role: "owner" | "editor"
  onChange: (kind: string, scope: string, reaction: Reaction) => void; disabled?: boolean
}) {
  return <section aria-labelledby="events-heading" className="grid gap-4">
    <h3 id="events-heading" className="font-medium">Events</h3>
    {kinds.map(row => {
      const capped = row.integration === "off"
      const hint = reactionHint(row.urgency, role, capped)
      return <fieldset key={row.kind} className="grid gap-2" disabled={disabled}>
        <legend className="mb-1 text-haku-secondary">{row.title}{row.urgency === "critical" && <span className="ml-1 text-xs">· Alarm</span>}</legend>
        <label className="grid gap-1 text-xs">
          <span className="text-muted-foreground">Integration</span>
          <ReactionSelect label={`${row.title} for the integration`} value={row.integration} urgency={row.urgency} role={role} disabled={disabled}
            onChange={reaction => onChange(row.kind, "integration", reaction)} />
        </label>
        {displays.map(display => <label key={display.id} className="grid gap-1 text-xs">
          <span className="text-muted-foreground">{display.title}</span>
          <ReactionSelect label={`${row.title} on ${display.title}`} value={capped ? "off" : row.displays[display.id] ?? row.integration}
            urgency={row.urgency} role={role} disabled={disabled || capped} onChange={reaction => onChange(row.kind, display.id, reaction)} />
        </label>)}
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      </fieldset>
    })}
  </section>
}
