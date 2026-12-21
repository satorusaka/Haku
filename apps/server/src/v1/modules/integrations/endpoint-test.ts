// The Test button beside a Home Assistant address: checks the address under the connection policy
// and opens its WebSocket, without a token, so a typo or a blocked address shows before the Owner enters the rest.
import { EndpointError, dialHomeAssistantSocket } from './endpoint-policy.ts'
import type { SocketOptions } from './endpoint-policy.ts'
import type { AddressTestResult } from './runtime/address-test.ts'

const answerMs = 4000

/** Tests a connection's address. A Home Assistant server says which version it runs before asking for a token. */
export async function testEndpoint(endpoint: string, options: SocketOptions = {}): Promise<AddressTestResult> {
  let socket: Awaited<ReturnType<typeof dialHomeAssistantSocket>>
  try {
    socket = await dialHomeAssistantSocket(endpoint, options)
  } catch (error) {
    if (error instanceof EndpointError && error.reason !== 'unreachable') return { result: 'refused', message: refusal(error.reason) }
    return { result: 'unreachable', message: 'Nothing answered at this address.' }
  }
  const address = new URL(endpoint).host
  return new Promise<AddressTestResult>(resolve => {
    const timer = setTimeout(() => finish({ result: 'unreachable', message: 'Nothing answered at this address in time.' }), answerMs)
    function finish(result: AddressTestResult) {
      clearTimeout(timer)
      socket.removeAllListeners()
      socket.on('error', () => {})
      socket.terminate()
      resolve(result)
    }
    socket.on('message', (data: Buffer) => {
      let message: unknown
      try { message = JSON.parse(data.toString('utf8')) } catch { message = undefined }
      const hello = message as { type?: unknown; ha_version?: unknown } | undefined
      if (hello?.type === 'auth_required') {
        const version = typeof hello.ha_version === 'string' && /^[\w.-]{1,32}$/.test(hello.ha_version) ? hello.ha_version : undefined
        finish({ result: 'reachable', address, ...version ? { detail: `Home Assistant ${version}` } : {} })
      } else finish({ result: 'unreachable', message: 'Something answered, but it isn’t Home Assistant.' })
    })
    socket.on('unexpected-response', (_request, response) => {
      const status = response.statusCode ?? 0
      finish({ result: 'unreachable', message: status === 404 ? 'Something answered, but it isn’t Home Assistant.' : `The server answered with HTTP ${status}.` })
    })
    socket.on('error', (error: NodeJS.ErrnoException) => {
      const certificate = /CERT|SELF_SIGNED|UNABLE_TO_VERIFY/i.test(error.code ?? '')
      finish({ result: 'unreachable', message: certificate ? 'Its certificate isn’t trusted. Use a certificate from a public authority, such as Let’s Encrypt.' : 'Nothing answered at this address.' })
    })
  })
}

function refusal(reason: 'invalidEndpoint' | 'restrictedEndpoint') {
  return reason === 'invalidEndpoint' ? 'Enter an http or https address, such as https://homeassistant.local:8123.'
    : 'Haku can’t use this address. Plain http works only on your private network, and never for this server itself.'
}
