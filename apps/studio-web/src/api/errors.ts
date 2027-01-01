import { RequestError } from "@haku/browser"

export type ProblemContext = "sign-in" | "load" | "create-display" | "pairing-link" | "revoke-pairing" | "current-password" | "edit-connection"

function retryTime({ problem }: RequestError) {
  const at = problem.retryAt ? new Date(problem.retryAt) : undefined
  return at && !Number.isNaN(at.getTime()) ? at.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : undefined
}

/** When GitHub's request limit caused this: when it takes requests again, and whether a connected account was used. */
export function gitHubLimit(error: unknown) {
  if (!(error instanceof RequestError) || error.problem.code !== "GITHUB_RATE_LIMITED") return undefined
  return { time: retryTime(error), connected: error.problem.githubConnected === true }
}

/**
 * Studio copy for Server v1 Problem codes: what happened and how to fix it. The server's detail
 * text is generic ("Conflict"), so machine codes drive the message, never the text.
 */
export function problemMessage(error: unknown, context: ProblemContext = "load"): string {
  if (!(error instanceof RequestError)) return "Can’t reach Haku. Check the connection and try again."
  const { status } = error
  const code = error.problem.code
  switch (code) {
    case "INVALID_CREDENTIALS":
      if (context === "current-password") return "The current password is incorrect. Check it and try again."
      return "That username and password don’t match. Check them and try again."
    case "CREDENTIALS_CHANGED":
      return "Your sign-in details changed. Enter the current password and try again."
    case "TRY_LATER":
      return context === "sign-in"
        ? "Too many sign-in attempts. Wait a minute, then try again."
        : "Haku is busy. Wait a moment, then try again."
    case "SESSION_REQUIRED":
      return "Your session ended. Sign in again."
    case "ORIGIN_DENIED":
      return "Haku refused this request because Studio isn’t on Haku’s configured address. Open Studio from that address."
    case "OIDC_UNAVAILABLE":
      return "Haku can’t reach your identity provider. Try again in a moment."
    case "OIDC_REQUIRED":
      return "This household signs in with OpenID Connect only."
    case "INCOMPATIBLE_SERVER":
    case "UNSUPPORTED_PROTOCOL":
      return "This version of Studio doesn’t match the server. Reload the page to update it."
    case "IMAGE_STORAGE_FULL":
      return "Background images have used the household’s 1 GB. Delete images you no longer use, then try again."
    case "INTEGRATION_NOT_CONNECTED":
      return "This integration isn’t connected. Try again once it is."
    case "PHOTO_SOURCE_FAILED":
      return error.problem.testMessage ?? "The photo source couldn’t answer. Try again in a moment."
    case "SETTING_SEARCH_FAILED":
      return error.problem.testMessage ?? "The extension couldn’t search. Try again in a moment."
    case "IMAGE_IN_USE":
      return "A draft or a published display shows this image. Choose another background there first."
    case "INVALID_IMAGE":
      return "Haku couldn’t read that image. Use a JPEG, PNG, WebP or AVIF file up to 20 MB."
    case "SETTINGS_CHANGED":
      return "Someone changed these settings at the same time. Haku loaded their change; make yours again."
    case "SETTINGS_LIMIT":
      return "These settings have been saved too many times. Contact the Owner."
    case "SPACE_UNAVAILABLE":
      return "That Space is archived or no longer available. Choose another Space."
    case "DEFAULT_SPACE_PROTECTED":
      return "The installation’s default Space must stay active."
    case "SPACE_HAS_DISPLAYS":
      return "This Space still has an active display. Retire its displays before archiving the Space."
    case "RESOURCE_RETIRED":
      return "This resource has been retired. Choose another resource."
    case "INVALID_SETUP":
      return "That setup code is wrong or has expired."
    case "OWNER_EXISTS":
      return "This Haku already has an Owner. Sign in instead."
    case "INVALID_INVITATION":
      return "This invitation is invalid or expired. Ask the Owner for a new invitation."
    case "INVITATION_LIMIT":
      return "The server has reached its invitation limit. Wait for an invitation to expire or be used."
    case "USERNAME_IN_USE":
      return "That username is already in use. Choose another."
    case "ACCOUNT_DISABLED":
      return "This Editor’s account has been disabled."
    case "INTEGRATION_TEST_FAILED":
      return "The connection couldn’t be verified again. Check the provider and try again."
    case "SAME_INTEGRATION":
      return "Choose a different integration to replace it with."
    case "INVALID_REPLACEMENT":
      return "Something changed while you were choosing. Check the replacements and try again."
    case "INTEGRATION_READ_ONLY":
      return "This connection supplies read-only measurements."
    case "INTEGRATION_IN_USE":
      return "Remove this connection’s widgets from published displays before retiring it."
    case "INVALID_CONNECTION_SETTINGS":
      return "Check the extension’s settings."
    case "INTEGRATION_CREDENTIAL_REQUIRED":
      return "Enter the token again to use a new address. Haku never sends a saved token to a different address."
    case "INTEGRATION_CHANGED":
      return "This connection changed while you were editing it. Close this and try again."
    case "PROVIDER_CHANGED":
      if (context === "edit-connection") return "This address or token reaches a different account or server. Use the original one, or add a new connection."
      return "This token identifies a different provider. Use a token for the original connection."
    case "GITHUB_RATE_LIMITED": {
      const time = retryTime(error)
      const wait = time
        ? `GitHub has had too many requests from your network. Installed extensions keep working; try again after ${time}.`
        : "GitHub has had too many requests from your network. Installed extensions keep working; try again later."
      return error.problem.githubConnected === false ? `${wait} Connecting a GitHub account under Sources raises the limit.` : wait
    }
    case "GITHUB_SIGN_IN_UNAVAILABLE":
      return "GitHub sign-in is turned off on this Haku server. Remove HAKU_GITHUB_CLIENT_ID=off from its settings and restart it."
    case "GITHUB_APP_REFUSED":
      return "GitHub refused this server’s GitHub app. In the app’s settings on GitHub, tick Enable Device Flow, and check HAKU_GITHUB_CLIENT_ID."
    case "GITHUB_UNREACHABLE":
      return "Haku couldn’t reach GitHub to connect your account. Try again in a moment."
    case "EXTENSION_CATALOG_UNAVAILABLE":
      return "Haku can’t reach GitHub right now. Installed extensions keep working; try again in a moment."
    case "INVALID_EXTENSION_SOURCE":
      return "That repository isn’t a public Haku extension source. Check the URL."
    case "INVALID_EXTENSION_REPOSITORY":
      return "Enter a GitHub repository URL, such as https://github.com/owner/repo."
    case "EXTENSION_SOURCE_LIMIT":
      return "Haku has reached its limit of added repositories. Remove one first."
    case "EXTENSION_SOURCE_NOT_REGISTERED":
      return "This repository isn’t in the catalog or your sources. Add it under Sources first."
    case "EXTENSION_SOURCE_CHANGED":
    case "EXTENSION_SOURCE_CONFLICT":
      return "An extension with this ID comes from a different repository. Haku won’t replace it."
    case "EXTENSION_RELEASE_CHANGED":
      return "The release changed on GitHub since you opened it. Reload and review it again."
    case "EXTENSION_PIN_MISMATCH":
      return "This release changed on GitHub after it was added to the catalog, so Haku won’t install it. Wait for the catalog to add it again."
    case "EXTENSION_BLOCKED":
      return `This version is blocked.${error.problem.reason ? ` ${error.problem.reason}` : ""}`
    case "OAUTH_CLIENT_REQUIRED":
      return "Enter the client ID in this connection’s settings first, then sign in."
    case "TOO_MANY_SIGN_INS":
      return "Too many sign-ins are waiting. Finish or wait 10 minutes, then try again."
    case "RUNTIME_CONSENT_REQUIRED":
      return "This release runs code on the server. Review what it can reach, then choose Install and allow."
    case "EXTENSION_ARTIFACT_MISMATCH":
      return "A file in this release doesn’t match the digest in its manifest. Nothing was installed."
    case "INCOMPATIBLE_EXTENSION":
      return "This release needs a newer version of Haku."
    case "INVALID_EXTENSION_MANIFEST":
    case "INVALID_EXTENSION_ARTIFACT":
    case "INVALID_EXTENSION_CAPABILITY":
    case "EXTENSION_SOURCE_MISMATCH":
      return "This release isn’t a valid Haku extension. Nothing was installed."
    case "EXTENSION_CAPABILITY_CONFLICT":
      return "Another installed extension already defines a capability in this release. Nothing was installed."
    case "EXTENSION_LINK_UNSUPPORTED":
      return "This kind of connection can’t provide an extension’s capabilities."
    case "EXTENSION_SECRET_REDEFINED":
      return "This release would send a secret you entered somewhere new. Haku won’t update it; the publisher must ask for a new setting instead."
    case "SIGN_IN_NOT_REVOCABLE":
      return "This provider can’t be signed out. Remove the connection to end its sign-in."
    case "EXTENSION_DISPLAY_TOO_LARGE":
      return "A display would be too big with this release. Remove some widgets there and publish, then update."
    case "EXTENSION_UPDATE_BLOCKED":
      return "Some published displays use widgets or photos this release no longer offers. Change and publish those displays, then update."
    case "DEVELOPER_MODE_OFF":
      return "Developer mode is off. Turn it on under Extensions › Sources."
    case "TOO_MANY_COMPUTERS":
      return "Haku has reached its limit of connected computers. Remove one first."
    case "INVALID_EXTENSION_FILE":
      return "This isn’t a file that haku pack made, or it’s damaged. Pack the extension again."
    case "EXTENSION_ID_RESERVED":
      return "Its ID starts with haku., which only Haku’s own extensions use. Give it another ID."
    case "EXTENSION_CAPABILITY_IN_USE":
      return "Widgets you imported use data this would remove or change. Remove those widgets first."
    case "EXTENSION_ALREADY_INSTALLED":
      return "This extension is already installed."
    case "EXTENSION_INSTALL_LIMIT":
      return "Haku has reached its limit of installed extensions. Remove one first."
    case "CONNECTOR_TEST_FAILED":
      return "The connection couldn’t be verified. Test it again before adding it."
    case "INCOMPATIBLE_CONNECTOR_IDENTITY":
      return "The new release reads its service differently, so existing connections can’t move to it. Retire them first."
    case "EXTENSION_OUTSIDE_ROLLBACK_WINDOW":
      return "Haku keeps only the active release and the one before it. Install a newer release instead."
    case "EXTENSION_NO_ROLLBACK":
      return "There’s no earlier release to roll back to."
    case "EXTENSION_IN_USE":
      return "A published display or a connection still uses this extension."
    case "EXTENSION_VERSION_CHANGED":
      return "The extension was updated while you were working. Reload and try again."
    case "NOT_FOUND":
      return context === "pairing-link"
        ? "This display no longer exists. Go back to Displays."
        : "This item doesn’t exist or isn’t in your Spaces."
    case "INVALID_INPUT":
      return "Some details aren’t valid. Check the highlighted fields."
    case "UNAVAILABLE":
      return "Haku is starting or restarting. Wait a moment, then try again."
    case "PUBLICATION_TOO_LARGE":
      return "This display holds more than Haku can send to it. Remove some widgets or pages, then publish again."
    case "MEASUREMENT_UNAVAILABLE":
      return "Haku couldn’t check that every widget fits this display, so nothing was published. Try again in a moment."
    case "INVALID_PUBLICATION":
      return "Some widgets need attention before this display can publish. Fix the issues listed, then publish again."
  }
  if (status === 403) return "Only the Owner can do this."
  if (status >= 500) {
    if (context === "revoke-pairing") return "Haku couldn’t revoke the pairing. Try again."
    return context === "pairing-link"
      ? "Haku couldn’t create a pairing link. Try again."
      : "Haku couldn’t complete the request. Try again; nothing was lost."
  }
  // Server v1 titles are only the HTTP status text ("Unprocessable Content"), which tells nobody what to do.
  const { message } = error.problem
  if (message && !httpTitles.has(message)) return message
  return `Haku couldn’t complete the request (${code}). Try again, or reload the page if it keeps happening.`
}

const httpTitles = new Set([
  "Bad Request", "Unauthorized", "Forbidden", "Not Found", "Conflict", "Gone", "Unsupported Media Type",
  "Unprocessable Content", "Unprocessable Entity", "Upgrade Required", "Too Many Requests", "Service Unavailable",
])

export const isUnauthorized = (error: unknown) =>
  error instanceof RequestError && error.status === 401 && error.problem.code !== "INVALID_CREDENTIALS"

export const isNotFound = (error: unknown) => error instanceof RequestError && error.status === 404

/** Field issues from a 422/400 Problem, keyed by the last JSON-pointer segment ("/name" → "name"). */
export function fieldIssues(error: unknown): Record<string, string> {
  if (!(error instanceof RequestError) || !error.problem.issues) return {}
  return Object.fromEntries(error.problem.issues.map(issue => [issue.path.split("/").filter(Boolean).at(-1) ?? "", issue.message]))
}
