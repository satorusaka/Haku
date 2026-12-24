import { z } from 'zod'
import { displayRequestCodeSchema } from './v1-display-requests.ts'
import { extensionDigestSchema, extensionIdSchema, extensionLabelSchema, extensionRepositorySchema, extensionVersionSchema } from './v1-extensions.ts'

// A developer's computer running `haku dev --server` (HAK-619, doc 01 in P-HAK-11). It sends each build of one extension
// and reads how that runs; the Owner lets it in with a code, and still allows any new access in Studio.

const date = z.iso.datetime()
/** The codes and their alphabet are those of a screen that asks to be added. */
export const extensionComputerCodeSchema = displayRequestCodeSchema

/** POST /api/v1/extensions/computers, without signing in. */
export const v1ExtensionComputerRequestSchema = z.strictObject({
  name: extensionLabelSchema, os: extensionLabelSchema.max(60),
  extension: z.strictObject({ id: extensionIdSchema, title: extensionLabelSchema, repository: extensionRepositorySchema }),
})
export type V1ExtensionComputerRequest = z.infer<typeof v1ExtensionComputerRequestSchema>
/** The token goes in `Authorization: Bearer` from now on. Shown once; it does nothing until the code is approved. */
export const v1ExtensionComputerRequestedSchema = z.object({
  token: z.string().min(32).max(128), code: extensionComputerCodeSchema, codeExpiresAt: date,
})

/** What a waiting build asks the Owner for, in the words of Studio's dialog. */
const access = z.array(z.string().max(400)).max(64)
const buildWaiting = z.object({
  version: extensionVersionSchema, receivedAt: date,
  /** The extension isn't running a test build yet, so the Owner installs this one. */
  first: z.boolean(), access,
})
/** What became of a build that was sent. A refused one answers with a problem instead. */
export const v1ExtensionComputerBuildSchema = z.discriminatedUnion('state', [
  z.object({ state: z.literal('installed'), version: extensionVersionSchema, displays: z.int().min(0) }),
  buildWaiting.extend({ state: z.literal('waiting') }),
])
export type V1ExtensionComputerBuild = z.infer<typeof v1ExtensionComputerBuildSchema>

/** GET /api/v1/extensions/computers/current: what `haku dev` shows, read about once a second. */
export const v1ExtensionComputerStatusSchema = z.discriminatedUnion('state', [
  z.object({ state: z.literal('unapproved'), codeExpiresAt: date }),
  z.object({
    state: z.literal('connected'),
    /** The build running now, when this extension runs a test build. */
    running: extensionDigestSchema.nullable(),
    waiting: buildWaiting.nullable(),
    connections: z.array(z.object({
      id: z.uuid(), name: extensionLabelSchema, status: z.string().max(40),
      /** Why the module stopped, in its own words. */
      problem: z.string().max(600).nullable(),
      startedAt: date.nullable(),
      /** Requests Haku refused since it started, by host and reason. */
      refusedRequests: z.record(z.string(), z.int().min(0)),
      logs: z.array(z.object({ at: date, level: z.string().max(16), message: z.string().max(600) })).max(50),
    })).max(16),
  }),
])
export type V1ExtensionComputerStatus = z.infer<typeof v1ExtensionComputerStatusSchema>

/** A computer as the Owner sees it, before and after letting it in. */
const computer = z.object({
  id: z.uuid(), name: extensionLabelSchema, os: z.string().min(1).max(60), address: z.string().min(1).max(64),
  extension: z.object({ id: extensionIdSchema, title: extensionLabelSchema, repository: extensionRepositorySchema }),
  createdAt: date,
})
export const v1ExtensionComputerCodeSchema = z.strictObject({ code: extensionComputerCodeSchema })
/** POST /api/v1/extensions/computers/lookup: who shows this code. */
export const v1ExtensionComputerFoundSchema = computer
export const v1ExtensionComputerSchema = computer.extend({
  lastUsedAt: date,
  /** `haku dev` runs there now. */
  live: z.boolean(),
  waiting: buildWaiting.nullable(),
})
export type V1ExtensionComputer = z.infer<typeof v1ExtensionComputerSchema>
export const v1ExtensionComputerListSchema = z.object({ items: z.array(v1ExtensionComputerSchema).max(32) })
/** Installs the waiting build with the access it asks for; the digest holds it to what the Owner saw. */
export const v1ExtensionComputerInstallSchema = z.strictObject({ manifestDigest: extensionDigestSchema })
