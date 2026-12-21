import { useMutation, useQueryClient } from "@tanstack/react-query"
import { Link } from "react-router"
import type { V1IntegrationReplacement } from "@haku/contracts"
import { studioApi } from "@/api/client"
import { problemMessage } from "@/api/errors"
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { plural } from "./replacement-choices"

export type Replaced = { from: string; result: V1IntegrationReplacement; retired: "yes" | "no" | "failed" }

const Displays = ({ items }: { items: V1IntegrationReplacement["keptDisplays"] }) => items.map((display, index) => <span key={display.id}>
  {index ? ", " : ""}<Link className="underline underline-offset-2" to={`/displays/${display.id}/editor`}>{display.name}</Link>
</span>)

/** What a replacement moved, on the new integration's page, with Undo while the old connection is still there. */
export function ReplacedNotice({ replaced: { from, result, retired } }: { replaced: Replaced }) {
  const client = useQueryClient()
  const undo = useMutation({
    mutationFn: () => studioApi.undoIntegrationReplacement(result.id),
    onSuccess: () => { void client.invalidateQueries() },
  })
  const kept = undo.data ? undo.data.keptDisplays : result.keptDisplays
  const moved = result.displays.reduce((total, display) => total + display.widgetCount, 0)
  const title = undo.isSuccess ? `Undone. ${from} is back in use.`
    : `${moved ? `${plural(moved, "widget")} moved` : result.householdDefaults ? "Household defaults moved" : "Nothing moved"}${retired === "yes" ? `, and ${from} is retired` : ""}.`
  return <Alert variant={kept.length || undo.isError || retired === "failed" ? "warning" : "success"} role="status" className="mt-3">
    <AlertTitle>{title}</AlertTitle>
    {(kept.length > 0 || undo.isError || (retired === "failed" && !undo.isSuccess)) && <AlertDescription>
      {kept.length > 0 && <p>{undo.data ? "Changed since, so left as they are: " : "Couldn’t update, so left as they were: "}<Displays items={kept} /></p>}
      {retired === "failed" && !undo.isSuccess && <p>{from} is still in use, so it wasn’t retired.</p>}
      {undo.isError && <p>{problemMessage(undo.error)}</p>}
    </AlertDescription>}
    {retired !== "yes" && !undo.isSuccess && <AlertAction>
      <Button variant="outline" size="sm" loading={undo.isPending} onClick={() => undo.mutate()}>Undo</Button>
    </AlertAction>}
  </Alert>
}
