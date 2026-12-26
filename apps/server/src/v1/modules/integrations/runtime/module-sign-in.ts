// A code sign-in with steps of the service's own (HAK-703): the module's `signIn` handlers get the code, ask whether the
// Owner approved it and sign out, each in a sandbox apart from the running connection. Haku keeps the token.
import type { OAuthState } from '@haku/extension-host/broker'
import { askSignInCode, askSignInToken } from '@haku/extension-host/check'
import { startRunner } from '@haku/extension-host/host'
import type { RunnerStore } from '@haku/extension-host/host'
import type { DeviceStrategy } from '../sign-in.ts'

type Options = Omit<Parameters<typeof startRunner>[0], 'oauth'>

/** The steps of one sign-in. The sandbox starts with the first and stops once the sign-in is over. */
export function moduleSignIn(options: Options): Pick<DeviceStrategy<OAuthState>, 'start' | 'poll' | 'close'> {
  let runner: Awaited<ReturnType<typeof startRunner>> | undefined
  let state: unknown
  return {
    async start() {
      runner = await startRunner({ ...options, oauth: { state: null, save: async () => {} } })
      const { answer, error } = await askSignInCode(runner)
      if (!answer) throw new Error(error)
      state = answer.state
      return {
        // The module's own state stands in for the code Haku polls with.
        deviceCode: '', userCode: answer.code, verificationUri: answer.url, verificationUriComplete: answer.completeUrl,
        expiresAt: Date.now() + answer.expiresSeconds * 1000, intervalMs: answer.pollSeconds * 1000,
      }
    },
    async poll() {
      const { answer, error } = await askSignInToken(runner!, state)
      if (!answer) throw new Error(error)
      if (answer === 'waiting') return 'pending'
      if (answer === 'denied' || answer === 'expired') throw Object.assign(new Error('The sign-in ended.'), { oauthError: answer === 'denied' ? 'access_denied' : 'expired_token' })
      return { accessToken: answer.token, signedInAt: new Date().toISOString() }
    },
    close: () => runner?.stop(),
  }
}

/** Lets the module sign out at the service, with what it had stored while it was signed in. */
export async function endModuleSignIn(options: Options & { store: RunnerStore }, state: OAuthState) {
  const runner = await startRunner({ ...options, oauth: { state, save: async () => {} } })
  try { await runner.call('signIn.end', []) } finally { runner.stop() }
}
