// Machine-readable results for test:all. Node emits these events in test order.
import { relative } from 'node:path'
import { inspect } from 'node:util'

// Prefix records to keep ordinary command output out of the results.
export const prefix = '@leandesk '
export const packet = (row) => prefix + JSON.stringify(row) + '\n'

export default async function* results(events) {
  const parents = []
  for await (const { type, data } of events) {
    if (type === 'test:start') {
      parents.length = data.nesting
      parents.push(data.name)
      continue
    }
    if (
      (type !== 'test:fail' && type !== 'test:pass') ||
      data.todo ||
      data.skip
    )
      continue
    const name = [...parents.slice(0, data.nesting), data.name].join(' › ')
    const ms = data.details?.duration_ms
    if (type === 'test:pass') {
      // A deeper entry means this group already printed its children.
      if (parents.length === data.nesting + 1)
        yield packet({ name, ms, passed: true })
      continue
    }
    const error = data.details?.error
    // The failing children have their own results. Count a parent only if
    // it has a failure of its own, such as a failing cleanup hook.
    if (error?.failureType === 'subtestsFailed') continue
    const cause = error?.cause ?? error
    const result = {
      name,
      ms,
      file: data.file && relative(process.cwd(), data.file),
      line: data.line,
      column: data.column,
      message: cause?.message || error?.message || String(cause),
      stack: cause?.stack || error?.stack,
    }
    // Native fetch often reports only "fetch failed" at the top level.
    const reason = cause?.cause
    if (reason?.code || reason?.message) {
      result.cause = { code: reason.code, message: reason.message }
    }
    if (cause?.code === 'ERR_ASSERTION') {
      for (const key of ['operator', 'expected', 'actual']) {
        if (key in cause)
          result[key] = inspect(cause[key], {
            depth: 3,
            maxArrayLength: 20,
            maxStringLength: 1000,
          }).slice(0, 2000)
      }
    }
    yield packet(result)
  }
  yield packet({ complete: true })
}
