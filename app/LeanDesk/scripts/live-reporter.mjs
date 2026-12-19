// Vitest and Playwright call different hooks. Both send the same one-line
// records used by node:test so test:all can print results before suite exit.
import { relative } from 'node:path'
import { packet } from './node-failures.mjs'

const send = (row) => process.stdout.write(packet(row))
const file = (path) => path && relative(process.cwd(), path)
function details(errors) {
  return {
    message: errors.map((e) => e.message || e.value || String(e)).join('\n'),
    stack: errors
      .map((e) => e.stack)
      .filter(Boolean)
      .join('\n'),
  }
}

export default class LiveReporter {
  // Vitest
  onTestCaseResult(test) {
    const result = test.result()
    if (result.state !== 'passed' && result.state !== 'failed') return
    send({
      name: test.fullName,
      file: file(test.module.moduleId),
      ...test.location,
      ms: test.diagnostic()?.duration,
      passed: result.state === 'passed',
      ...details(result.errors ?? []),
    })
  }
  onTestModuleEnd(module) {
    for (const item of [module, ...module.children.allSuites()]) {
      const errors = item.errors()
      if (errors.length)
        send({
          issue: true,
          name: item.fullName || module.relativeModuleId,
          file: file(module.moduleId),
          ...details(errors),
        })
    }
  }
  onTestRunEnd(_modules, errors) {
    for (const e of errors) this.onError(e)
    send({ complete: true })
  }

  // Playwright
  printsToStdio() {
    return true
  }
  onTestEnd(test, result) {
    if (result.status === 'skipped') return
    const passed = result.status === test.expectedStatus
    if (
      !passed &&
      result.retry < test.retries &&
      result.status !== 'interrupted'
    )
      return
    const { file: path, line, column } = test.location
    const errors = result.errors ?? []
    send({
      name: test.titlePath().slice(3).join(' › ') || test.title,
      file: file(path),
      line,
      column,
      passed,
      ms: test.results.reduce((sum, r) => sum + r.duration, 0),
      ...details(errors),
      ...(!passed && !errors.length
        ? {
            message:
              'Expected ' + test.expectedStatus + ', got ' + result.status,
          }
        : {}),
      artifacts: result.attachments
        .filter((a) => a.path)
        .map((a) => file(a.path)),
    })
  }
  onError(error) {
    send({
      issue: true,
      name: 'Runner',
      ...error.location,
      ...details([error]),
    })
  }
  onEnd() {
    send({ complete: true })
  }
}
