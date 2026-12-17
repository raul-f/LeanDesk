import {
  parseResponse,
  type Input,
  type Output,
  type Route,
} from '@leandesk/shared'
export class Conflict extends Error {}
export class Superseded extends Error {}
let workspace = ''
export async function api<K extends Route>(
  name: K,
  ...args: {} extends Input<K>
    ? [body?: Input<K>, signal?: AbortSignal]
    : [body: Input<K>, signal?: AbortSignal]
): Promise<Output<K>> {
  const [body, signal] = args
  const timeout = AbortSignal.timeout(
    name === 'diagnostics'
      ? 310000
      : name === 'trace'
        ? 165000
        : ['sync', 'goal'].includes(name)
          ? 65000
          : 6500,
  )
  const r = await fetch('/api/' + name, {
    method: 'POST',
    body: JSON.stringify({ workspace, ...body }),
    headers: { 'Content-Type': 'application/json', 'X-Lean-Desk': '1' },
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  })
  const v = await r.json()
  if (!r.ok) {
    if (r.status === 409) throw new Conflict(v.error)
    if (r.status === 412) throw new Superseded(v.error)
    throw new Error(v.error)
  }
  const data = parseResponse(name, v)
  if (name === 'load' && 'workspace' in data) workspace = data.workspace
  return data
}
