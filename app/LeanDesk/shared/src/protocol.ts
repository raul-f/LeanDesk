import { z } from 'zod'

import { appearanceSchema, savedSettings } from './settings'
export * from './settings'

const index = z.int().nonnegative()
export const point = z.object({ line: index, character: index })
export const range = z.object({ start: point, end: point })
export const goals = z.array(z.string()).nullable()
export const message = z.looseObject({
  message: z.string(),
  severity: z.int().min(1).max(4).default(3),
  range,
})
export const worksheet = z
  .string()
  .max(1_000_000)
  .refine(
    (text) =>
      !text.includes('\r') && !text.includes('\0') && text.isWellFormed(),
    'Use valid Unicode with LF line endings.',
  )
const environment = z.enum(['core', 'mathlib'])
export type Environment = z.infer<typeof environment>
export const automaticLimit = 3
export const maxLimit = 8
const limit = index.max(maxLimit)
const status = z.object({
  loaded: z.array(z.uuid()).optional(),
  workspace: z.string(),
  engine: z.string(),
  online: z.boolean(),
  generation: index,
  token: z.string().nullable(),
  problem: z.string(),
  digest: z.string(),
  storageOffline: z.boolean().optional(),
})
const empty = z.strictObject({})
const position = point.extend({ token: z.string() }).strict()
const traceRow = point.extend({ source: z.string(), lineStart: index, goals })
const revision = z.object({ name: z.string(), time: index, bytes: index })

const saveKind = z.enum(['auto', 'manual', 'restore'])
export type SaveKind = z.infer<typeof saveKind>
export const hoverInfo = z
  .object({
    contents: z.object({
      kind: z.enum(['plaintext', 'markdown']),
      value: z.string(),
    }),
    range: range.optional(),
  })
  .nullable()
const counter = z.string().regex(/^(0|[1-9]\d{0,18})$/)
const title = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .refine((s) => s.isWellFormed() && !/[\p{Cc}]/u.test(s))
export const credentials = z.strictObject({
  client: z.uuid(),
  generation: counter,
})
export type Credentials = z.infer<typeof credentials>
const tab = z.object({
  id: z.uuid(),
  title,
  pinned: z.boolean(),
  suspended: z.boolean(),
  digest: counter,
})
const board = z.object({
  preferences: savedSettings.optional(),
  limit,
  active: z.uuid(),
  revision: counter,
  generation: counter,
  writer: z.boolean(),
  tabs: z.array(tab).min(1),
  trash: z.array(tab.extend({ expires: z.string() })),
})
export type Board = z.infer<typeof board>
const target = z.object({ id: z.uuid() })
const action = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('new') }),
  z.strictObject({ type: z.literal('limit'), limit }),
  target
    .extend({ type: z.literal('suspend'), suspended: z.boolean() })
    .strict(),
  target.extend({ type: z.literal('select') }).strict(),
  target.extend({ type: z.literal('duplicate'), text: worksheet }).strict(),
  target.extend({ type: z.literal('rename'), title }).strict(),
  target.extend({ type: z.literal('pin'), pinned: z.boolean() }).strict(),
  target.extend({ type: z.literal('move'), position: index }).strict(),
  target.extend({ type: z.literal('close'), digest: counter }).strict(),
  target.extend({ type: z.literal('restore') }).strict(),
])
export type Action = z.infer<typeof action>
export const requests = {
  access: z.discriminatedUnion('mode', [
    z.strictObject({
      mode: z.literal('open'),
      client: z.uuid(),
      seed: appearanceSchema.optional(),
    }),
    z.strictObject({
      mode: z.literal('take'),
      client: z.uuid(),
      generation: counter,
    }),
    z.strictObject({
      mode: z.literal('renew'),
      client: z.uuid(),
      generation: counter,
    }),
    z.strictObject({
      mode: z.literal('release'),
      client: z.uuid(),
      generation: counter,
    }),
  ]),
  preferences: savedSettings.extend({ auth: credentials }),
  read: target.strict(),
  change: z.strictObject({ revision: counter, action, auth: credentials }),
  load: empty,
  status: empty,
  restart: empty,
  history: empty,
  revision: z.strictObject({ name: z.string() }),
  save: z.strictObject({
    id: z.uuid().optional(),
    auth: credentials.optional(),
    edited: z.boolean().optional(),
    base: z.string(),
    text: worksheet,
    kind: saveKind.optional(),
  }),
  sync: z.strictObject({
    id: z.uuid().optional(),
    sequence: index.optional(),
    text: worksheet,
    environment: environment.optional(),
  }),
  hover: position,
  goal: position,
  trace: position,
  diagnostics: z.strictObject({ token: z.string() }),
}
export type Route = keyof typeof requests
export const responses = {
  access: board,
  preferences: savedSettings,
  change: board,
  read: z.object({ text: worksheet, digest: counter }),
  load: status.extend({
    id: z.uuid().optional(),
    storage: z.enum(['file', 'postgres', 'temporary']).optional(),
    text: worksheet,
    mathlib: z.enum(['ready', 'missing', 'damaged']).optional(),
    container: z.boolean().optional(),
  }),
  status,
  restart: z.object({ ok: z.literal(true) }),
  history: z.array(revision),
  revision: z.object({ text: worksheet }),
  save: z.object({ digest: z.string() }),
  sync: z.object({
    token: z.string(),
    generation: index,
    engine: z.string(),
    id: z.uuid().optional(),
    sequence: index.optional(),
    loaded: z.array(z.uuid()).optional(),
  }),
  hover: hoverInfo,
  goal: z.object({ goals }),
  diagnostics: z.object({ messages: z.array(message) }),
  trace: z.object({
    steps: z.array(traceRow),
    active: z.int().min(-1),
    start: index,
    total: index,
  }),
} satisfies Record<Route, z.ZodType>
export type Input<K extends Route> = z.input<(typeof requests)[K]>
export type Output<K extends Route> = z.output<(typeof responses)[K]>
export type Point = z.infer<typeof point>
export type Range = z.infer<typeof range>
export type Msg = z.infer<typeof message>
export type Row = z.infer<typeof traceRow>
export type Revision = z.infer<typeof revision>
export function parseResponse<K extends Route>(
  name: K,
  value: unknown,
): Output<K> {
  const result = responses[name].safeParse(value)
  if (!result.success)
    throw new Error(
      'Unexpected reply for ' +
        name +
        '. Check the LeanDesk version and refresh.',
    )
  return result.data as Output<K>
}
