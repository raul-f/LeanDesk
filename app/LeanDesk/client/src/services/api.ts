import {
  parseResponse,
  type Credentials,
  type Input,
  type Output,
  type Route,
} from '@leandesk/shared'
export class RequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
  }
}
export class Conflict extends Error {}
export class Paused extends Error {}
export class Superseded extends Error {}
let workspace = ''
let writer: Credentials | undefined
export function setWriter(auth?: Credentials) {
  writer = auth
}
export async function api<K extends Route>(
  name: K,
  ...args: {} extends Input<K>
    ? [body?: Input<K>, signal?: AbortSignal]
    : [body: Input<K>, signal?: AbortSignal]
): Promise<Output<K>> {
  const [body, signal] = args
  const timeout = AbortSignal.timeout(
    name === 'archive'
      ? 90000
      : name === 'diagnostics'
        ? 310000
        : name === 'trace' || name === 'goal'
          ? 165000
          : name === 'sync'
            ? 65000
            : 6500,
  )
  const requestSignal = signal ? AbortSignal.any([signal, timeout]) : timeout
  let r: Response, v
  try {
    r = await fetch('/api/' + name, {
      method: 'POST',
      body: JSON.stringify({ workspace, writer, ...body }),
      keepalive:
        name === 'access' && (body as Input<'access'>).mode === 'release',
      headers: { 'Content-Type': 'application/json', 'X-Lean-Desk': '1' },
      signal: requestSignal,
    })
    v = await r.json().catch((error) => {
      if (r.ok || requestSignal.aborted) throw error
      return { error: 'Request failed (HTTP ' + r.status + ').' }
    })
  } catch (error) {
    if (
      requestSignal.aborted &&
      requestSignal.reason === timeout.reason &&
      timeout.aborted
    ) {
      const message: Partial<Record<Route, string>> = {
        save: 'Save timed out. The server may still be writing your worksheet.',
        load: 'Opening the worksheet timed out. Check the terminal and reload.',
        diagnostics: 'Checking the worksheet timed out. Try Restart Lean.',
        trace: 'Trace timed out. Retry Trace or use Goal.',
        goal: 'The goal query timed out. Move the cursor or retry.',
        sync: 'Lean did not respond in time. Try Restart Lean.',
      }
      throw new Error(
        message[name] ?? 'Local server timed out. Check the terminal.',
      )
    }
    throw error
  }
  if (!r.ok) {
    const message = v?.error || 'Request failed (HTTP ' + r.status + ').'
    if (r.status === 422 && name !== 'save') throw new Paused(message)
    if (r.status === 409) throw new Conflict(message)
    if (r.status === 412) throw new Superseded(message)
    throw new RequestError(message, r.status)
  }
  const data = parseResponse(name, v)
  if (name === 'load' && data && 'workspace' in data) workspace = data.workspace
  return data
}

export function explain(err: unknown) {
  return err instanceof TypeError
    ? 'Local server unavailable. Check the terminal.'
    : String((err as Error).message).slice(-500)
}
