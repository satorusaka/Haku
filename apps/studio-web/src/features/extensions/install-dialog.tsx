import { RequestError } from "@haku/browser"
import { AlertCircleIcon, InformationCircleIcon } from "@hugeicons/core-free-icons"
import { useState } from "react"
import { problemMessage } from "@/api/errors"
import { DetailRow } from "@/components/haku/detail-section"
import { StudioIcon } from "@/components/haku/icon"
import { ResponsiveOverlay } from "@/components/haku/responsive-overlay"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { useMediaQuery } from "@/shell/use-media-query"
import { contentsLabel, shortDigest, sourceLabels, useInstall, type ExtensionPreview } from "./data"
import { CodeNotice, RuntimePermissions } from "./runtime-permissions"

/**
 * Failed checks (K10) and incompatible releases (K11) are answers about the release, shown in place of its details.
 * K10 names the file whose digest didn't match; K11 names the Haku it needs and the newest release that fits.
 */
export function releaseProblem(error: unknown, version: string | undefined) {
  const problem = error instanceof RequestError ? error.problem : undefined
  const code = problem?.code
  if (code === "INCOMPATIBLE_EXTENSION") {
    const needs = problem?.needsHaku
    return {
      tone: "warning" as const, incompatible: true,
      title: `${version ? `Version ${version}` : "This release"} needs ${needs ? `Haku ${needs} or newer` : "a newer Haku"}.`,
      description: needs ? "Update Haku to install it." : "It uses settings this version doesn’t support yet.",
    }
  }
  if (code === "EXTENSION_BLOCKED") {
    return { tone: "error" as const, incompatible: false, title: `${version ? `Version ${version}` : "This release"} is blocked.`, description: problem?.reason ?? problemMessage(error) }
  }
  if (code === "EXTENSION_ARTIFACT_MISMATCH") {
    const artifact = problem?.artifact
    return {
      tone: "error" as const, incompatible: false, title: "This release failed Haku’s checks, so nothing was installed.",
      description: artifact
        ? `${artifact.path} doesn’t match the digest in its manifest: expected ${shortDigest(artifact.expectedSha256)}, received ${shortDigest(artifact.receivedSha256)}. Try again later or contact the publisher.`
        : problemMessage(error),
      digests: artifact && `Expected sha256:${artifact.expectedSha256}\nReceived sha256:${artifact.receivedSha256}`,
    }
  }
  const invalid = code?.startsWith("INVALID_EXTENSION") || code === "EXTENSION_SOURCE_MISMATCH"
  // The first file issue names what the publisher needs to fix, such as an unbounded capability field.
  const issue = invalid ? problem?.issues?.[0] : undefined
  return { tone: "error" as const, incompatible: false, title: invalid ? "This release isn’t a valid extension." : "Couldn’t load this release.",
    /** What to show where there's room for one line. */
    line: invalid ? undefined : problemMessage(error),
    description: issue ? `${problemMessage(error)} ${issue.path.slice(1)}: ${issue.message}` : problemMessage(error) }
}

/** Install preview (K8): restates what changes; nothing reaches a display until someone publishes. */
export function InstallDialog({ preview, open, onOpenChange, onInstalled, finalFocus }: {
  preview: ExtensionPreview
  open: boolean
  onOpenChange: (open: boolean) => void
  onInstalled?: () => void
  finalFocus: () => HTMLElement | null
}) {
  const phone = useMediaQuery("(width < 768px)")
  const install = useInstall()
  const runsCode = Boolean(preview.manifest.runtime)
  // The first extension that runs code shows the one-time notice before its permissions (HAK-203).
  const [noticeAccepted, setNoticeAccepted] = useState(false)
  const notice = runsCode && !preview.codeNoticeSeen && !noticeAccepted
  const widgets = preview.widgets.map(widget => widget.title).join(", ")
  return <ResponsiveOverlay phone={phone} open={open} onOpenChange={next => { if (!install.isPending) onOpenChange(next) }}
    onOpenChangeComplete={next => { if (!next) { install.reset(); setNoticeAccepted(false) } }} finalFocus={finalFocus}
    title={notice ? "Extensions can run code on your Haku server" : `Install ${preview.manifest.title} ${preview.version}?`}
    description={notice ? `${preview.manifest.title} includes a program that runs on this server.` : runsCode
      ? "It runs a program on this server with the access below."
      : undefined}
    footer={notice ? <>
      <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
      <Button variant="jade" onClick={() => setNoticeAccepted(true)}>Continue</Button>
    </> : <>
      <Button variant="ghost" disabled={install.isPending} onClick={() => onOpenChange(false)}>Cancel</Button>
      {/* mutateAsync resolves even if the dialog unmounts first, so the page always learns of the install. */}
      <Button variant="jade" loading={install.isPending} onClick={() => void install.mutateAsync(preview).then(() => {
        onInstalled?.()
        onOpenChange(false)
      }, () => {})}>{runsCode ? "Install and allow" : "Install"}</Button>
    </>}>
    {notice ? <CodeNotice /> : <>
    <dl className="-mx-4">
      <DetailRow label="Adds" meta={widgets || undefined}>{contentsLabel(preview.widgets.length, Boolean(preview.manifest.runtime))}</DetailRow>
      <DetailRow label="Source" meta={sourceLabels[preview.origin]} mono>{preview.repository}</DetailRow>
      <DetailRow label="Digest" meta="Matches the release manifest" mono>{shortDigest(preview.manifestDigest)}</DetailRow>
      {!runsCode && <DetailRow label="Access" meta="No code runs on the server">Read-only</DetailRow>}
    </dl>
    <RuntimePermissions manifest={preview.manifest} />
    {runsCode && <Alert variant="info" className="mt-4">
      <StudioIcon icon={InformationCircleIcon} aria-hidden />
      <AlertTitle>Next, add a connection.</AlertTitle>
      <AlertDescription>In Integrations, choose Add integration, then {preview.manifest.title}.</AlertDescription>
    </Alert>}
    {install.isError && <Alert variant="error" role="alert" className="mt-4">
      <StudioIcon icon={AlertCircleIcon} aria-hidden /><AlertTitle>{problemMessage(install.error)}</AlertTitle>
    </Alert>}
    </>}
  </ResponsiveOverlay>
}
