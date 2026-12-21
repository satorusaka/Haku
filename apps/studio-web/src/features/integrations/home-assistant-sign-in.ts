import { useMutation } from "@tanstack/react-query"
import { studioApi } from "@/api/client"

/**
 * Sign in with Home Assistant: Haku sends the Owner's browser to their Home Assistant's login page, and Home Assistant
 * sends them back to Haku. Studio keeps what they typed for the round trip, so a failed sign-in reopens the form as it was.
 */
const draftKey = "haku.home-assistant-sign-in"

export type HomeAssistantSignInDraft = { endpoint: string; name: string; allowDeviceControl: boolean; integrationId?: string }

export function readHomeAssistantSignInDraft(): HomeAssistantSignInDraft | null {
  try {
    const draft = JSON.parse(sessionStorage.getItem(draftKey) ?? "null") as HomeAssistantSignInDraft | null
    return draft && typeof draft.endpoint === "string" ? draft : null
  } catch {
    return null
  }
}

export function clearHomeAssistantSignInDraft() {
  try { sessionStorage.removeItem(draftKey) } catch { /* Private browsing: nothing was kept. */ }
}

/** Starts the sign-in and leaves Studio for Home Assistant's login page. */
export function useHomeAssistantSignIn() {
  return useMutation({
    gcTime: 0,
    // One sign-in for every provider (HAK-510): a new connection here, or an existing one signing in again.
    mutationFn: (draft: HomeAssistantSignInDraft) => {
      const name = draft.name.trim() ? { name: draft.name.trim() } : {}
      return draft.integrationId
        ? studioApi.startIntegrationSignIn(draft.integrationId, { endpoint: draft.endpoint, ...name })
        : studioApi.startHomeAssistantSignIn({ endpoint: draft.endpoint, allowDeviceControl: draft.allowDeviceControl, ...name })
    },
    onSuccess: (started, draft) => {
      if (!("authorizeUrl" in started)) return
      try { sessionStorage.setItem(draftKey, JSON.stringify(draft)) } catch { /* The form just starts empty if it comes back. */ }
      window.location.assign(started.authorizeUrl)
    },
  })
}

const testFailures = {
  unreachable: "Haku couldn’t reach Home Assistant at this address. Check that this server can reach it.",
  invalidCredentials: "Home Assistant didn’t accept the sign-in. Try again.",
  incompatible: "This Home Assistant is incompatible with this version of Haku.",
  restrictedEndpoint: "Haku can’t use this address. Plain HTTP works only with an IP address on your private network.",
}

/** What Home Assistant's trip back said, from the query Haku returns the Owner with. */
export function homeAssistantSignInOutcome(params: URLSearchParams): { ok: boolean; text: string } | null {
  const code = params.get("signIn")
  if (!code) return null
  const providerError = params.get("providerError")
  const detail = providerError && providerError !== "unreachable" ? ` (${providerError})` : ""
  switch (code) {
    case "signed-in": return { ok: true, text: "Signed in with Home Assistant. Haku keeps the sign-in until you revoke it in your Home Assistant profile." }
    case "OAUTH_DENIED": return { ok: false, text: `Home Assistant didn’t sign you in${detail}. Try again.` }
    case "OAUTH_EXCHANGE_FAILED": return { ok: false, text: providerError === "unreachable"
      ? "You signed in, but Haku couldn’t reach Home Assistant to finish. Check that this server can reach the address."
      : `Home Assistant refused the sign-in${detail}. Try again.` }
    case "INTEGRATION_TEST_FAILED": return { ok: false, text: testFailures[params.get("testResult") as keyof typeof testFailures] ?? testFailures.unreachable }
    case "PROVIDER_CHANGED": return { ok: false, text: "You signed in as a different Home Assistant user. Sign in as the user this connection uses, or add a new connection." }
    case "TOO_MANY_SIGN_INS": return { ok: false, text: "Too many sign-ins are waiting. Finish or wait 10 minutes, then try again." }
    default: return { ok: false, text: "That sign-in expired or was started elsewhere. Sign in again." }
  }
}

/** Drops the outcome from the address bar once it's been read. */
export function withoutSignInOutcome(params: URLSearchParams) {
  const next = new URLSearchParams(params)
  for (const key of ["signIn", "providerError", "testResult"]) next.delete(key)
  return next
}
