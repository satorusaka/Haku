// The connection to Home Assistant: signing in, asking, and what goes wrong.
import type { RuntimeAnswer, RuntimeContext } from 'haku-sdk/runtime'
import type { Settings } from './settings.ts'

export type Context = RuntimeContext<Settings>
const socket = 'home'
/** The states and registry of a home with thousands of entities come as one answer. */
const answerBytes = 32 * 1024 * 1024

/** Home Assistant answered that it won't do it. */
export class HomeAssistantError extends Error {
  readonly code: string
  constructor(code: string, message: string) {
    super(message)
    this.code = code
  }
}

/** The address the Owner typed, with its path and without a slash at the end. Haku takes one without a scheme as http. */
export const baseOf = ({ url }: Settings) => (url.includes('://') ? url : `http://${url}`).replace(/\/+$/, '')

/** The handle for what the connection signs in with: the Owner's sign-in, or a token they pasted. */
const credential = (ctx: Context) => ctx.oauth?.signedIn ? 'oauth' : ctx.hasSecret('token') ? 'token' : undefined
export const canSignIn = (ctx: Context) => credential(ctx) !== undefined

/** Home Assistant refused the sign-in: a new access token may do, and a pasted token is the Owner's to replace. */
export async function refused(ctx: Context) {
  if (credential(ctx) !== 'oauth') throw ctx.keyRejected('Home Assistant doesn’t accept this token.')
  await ctx.oauth!.renew()
}

/** Signs in on a connection that just opened. Home Assistant takes what is asked next in order, so nothing waits for its answer. */
export const authenticate = (ctx: Context) =>
  ctx.connections.send(socket, JSON.stringify({ type: 'auth', access_token: ctx.secret(credential(ctx)!) }))

/** Whether Home Assistant answers at the address. Its web app's manifest is the one thing with its name that needs no sign-in. */
export async function whatAnswers(ctx: Context) {
  const answer = await ctx.fetch(`${baseOf(ctx.settings)}/manifest.json`)
  return answer.ok && (await answer.json<{ short_name?: string } | null>())?.short_name === 'Home Assistant' ? 'Home Assistant' : null
}

/** Checks the sign-in, so a bad one is known for what it is, and opens the connection. Haku keeps it open from then on. */
export async function connect(ctx: Context) {
  const check = () => ctx.fetch(`${baseOf(ctx.settings)}/api/`, { headers: { authorization: `Bearer ${ctx.secret(credential(ctx)!)}` } })
  let answer = await check()
  if (answer.status === 401) {
    await refused(ctx)
    answer = await check()
  }
  if (!answer.ok) throw new Error(`Home Assistant answered ${answer.status}.`)
  await ctx.connections.open(socket, `${baseOf(ctx.settings).replace(/^http/, 'ws')}/api/websocket`, { answerBytes, skipLarge: true })
  await authenticate(ctx)
}

/** One command and its answer. Throws HomeAssistantError when Home Assistant refuses it. */
export async function ask<Item>(ctx: Context, message: Record<string, unknown>, options?: { list?: string; fields?: string[]; timeoutMs?: number }): Promise<RuntimeAnswer<Item>> {
  const got = await ctx.connections.request<Item>(socket, message, options)
  const { success, error } = got.answer
  if (!success) throw new HomeAssistantError(String(error?.code ?? 'unknown'), String(error?.message ?? 'Home Assistant refused the request.'))
  return got
}

/** The whole of a long list, with only the fields named. */
export async function listed<Item>(ctx: Context, message: Record<string, unknown>, list: string, fields: string[], timeoutMs?: number): Promise<Item[]> {
  const items: Item[] = []
  for await (const page of (await ask<Item>(ctx, message, { list, fields, timeoutMs })).pages()) items.push(...page)
  return items
}
