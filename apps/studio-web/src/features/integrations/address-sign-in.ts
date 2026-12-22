import { useMutation } from "@tanstack/react-query"
import { studioApi } from "@/api/client"

/**
 * Sign in on the provider's own page, at the address the Owner typed: Haku sends their browser to that login page, and
 * the provider sends them back to Haku. Studio keeps what they typed for the round trip, so a failed sign-in reopens
 * the form as it was.
 */
const draftKey = "haku.address-sign-in"

/** `provider` is its id in the list of what can be connected. */
export type AddressSignInDraft = { provider: string; endpoint: string; name: string; allowDeviceControl: boolean; integrationId?: string }

export function readSignInDraft(): AddressSignInDraft | null {
  try {
    const draft = JSON.parse(sessionStorage.getItem(draftKey) ?? "null") as AddressSignInDraft | null
    return draft && typeof draft.endpoint === "string" && typeof draft.provider === "string" ? draft : null
  } catch {
    return null
  }
}

export function clearSignInDraft() {
  try { sessionStorage.removeItem(draftKey) } catch { /* Private browsing: nothing was kept. */ }
}

/** Starts the sign-in and leaves Studio for the provider's login page. */
export function useAddressSignIn() {
  return useMutation({
    gcTime: 0,
    // One sign-in for every provider (HAK-510): a new connection here, or an existing one signing in again.
    mutationFn: (draft: AddressSignInDraft) => {
      const name = draft.name.trim() ? { name: draft.name.trim() } : {}
      return draft.integrationId
        ? studioApi.startIntegrationSignIn(draft.integrationId, { endpoint: draft.endpoint, ...name })
        : studioApi.startNewIntegrationSignIn({ provider: draft.provider, endpoint: draft.endpoint, allowDeviceControl: draft.allowDeviceControl, ...name })
    },
    onSuccess: (started, draft) => {
      if (!("authorizeUrl" in started)) return
      try { sessionStorage.setItem(draftKey, JSON.stringify(draft)) } catch { /* The form just starts empty if it comes back. */ }
      window.location.assign(started.authorizeUrl)
    },
  })
}

/** What the provider's trip back said, from the query Haku returns the Owner with. */
export type SignInReturn = { code: string; providerError: string | null; testResult: string | null }
export function readSignInReturn(params: URLSearchParams): SignInReturn | null {
  const code = params.get("signIn")
  return code ? { code, providerError: params.get("providerError"), testResult: params.get("testResult") } : null
}

const testFailure = (result: string | null, provider: string) => {
  switch (result) {
    case "invalidCredentials": return `${provider} didn’t accept the sign-in. Try again.`
    case "incompatible": return `This ${provider} is incompatible with this version of Haku.`
    case "restrictedEndpoint": return "Haku can’t use this address. Plain HTTP works only with an IP address on your private network."
    default: return `Haku couldn’t reach ${provider} at this address. Check that this server can reach it.`
  }
}

export function signInOutcome({ code, providerError, testResult }: SignInReturn, provider: string): { ok: boolean; text: string } {
  const detail = providerError && providerError !== "unreachable" ? ` (${providerError})` : ""
  switch (code) {
    case "signed-in": return { ok: true, text: `Signed in with ${provider}.` }
    case "OAUTH_DENIED": return { ok: false, text: `${provider} didn’t sign you in${detail}. Try again.` }
    case "OAUTH_EXCHANGE_FAILED": return { ok: false, text: providerError === "unreachable"
      ? `You signed in, but Haku couldn’t reach ${provider} to finish. Check that this server can reach the address.`
      : `${provider} refused the sign-in${detail}. Try again.` }
    case "INTEGRATION_TEST_FAILED": return { ok: false, text: testFailure(testResult, provider) }
    case "PROVIDER_CHANGED": return { ok: false, text: `You signed in as a different ${provider} user. Sign in as the user this connection uses, or add a new connection.` }
    case "TOO_MANY_SIGN_INS": return { ok: false, text: "Too many sign-ins are waiting. Finish or wait 10 minutes, then try again." }
    default: return { ok: false, text: "That sign-in expired or was started elsewhere. Sign in again." }
  }
}

/** Drops the outcome from the address bar once it's been read. */
export function withoutSignInReturn(params: URLSearchParams) {
  const next = new URLSearchParams(params)
  for (const key of ["signIn", "providerError", "testResult"]) next.delete(key)
  return next
}
