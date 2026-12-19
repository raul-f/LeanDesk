import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import { stripVTControlCharacters } from 'node:util'

export const reportPath = 'test-results/.last-run.json'
const clean = (value) => stripVTControlCharacters(String(value)).trim()

function vitest(report, add) {
  for (const group of report.testResults) {
    const file = relative(process.cwd(), group.name)
    const failures = group.assertionResults.filter((t) => t.status === 'failed')
    if (!failures.length && group.status === 'failed')
      add({
        file,
        name: 'Test file',
        message: group.message || 'File failed to load',
      })
    for (const test of group.assertionResults) {
      const name = test.fullName || test.title
      if (test.status === 'passed') add({ name, passed: true })
      if (test.status !== 'failed') continue
      const stack = test.failureMessages.join('\n')
      add({
        file,
        name,
        ...test.location,
        message: stack.split(/\n\s+at /)[0] || 'Assertion failed',
        stack,
      })
    }
  }
}

function playwright(report, add) {
  for (const error of report.errors ?? [])
    add({
      name: 'Playwright',
      message: error.message || error.value,
      stack: error.stack,
      ...error.location,
    })
  function visit(group, parents) {
    for (const spec of group.specs) {
      for (const test of spec.tests) {
        const name = [test.projectName, ...parents, spec.title]
          .filter(Boolean)
          .join(' › ')
        const last = test.results?.at(-1)
        if (test.status !== 'unexpected') {
          if (
            (test.status === 'expected' || test.status === 'flaky') &&
            last?.status === 'passed'
          )
            add({ name, passed: true })
          continue
        }
        const errors = last?.errors?.length ? last.errors : [last?.error]
        const details = errors
          .map((e) => e?.stack || e?.message || e?.value)
          .filter(Boolean)
          .join('\n')
        const file = resolve(report.config.rootDir, spec.file)
        add({
          name,
          file: relative(process.cwd(), file),
          line: spec.line,
          column: spec.column,
          message:
            last?.error?.message ||
            details ||
            'Expected ' + test.expectedStatus + ', got ' + last?.status,
          stack: details,
          artifacts: (last?.attachments ?? [])
            .filter((a) => a.path)
            .map((a) => relative(process.cwd(), a.path)),
        })
      }
    }
    for (const sub of group.suites ?? []) visit(sub, [...parents, sub.title])
  }
  for (const group of report.suites) visit(group, [])
}

function readResults(file, kind, add) {
  const raw = readFileSync(file, 'utf8').trim()
  if (kind === 'vitest') return vitest(JSON.parse(raw), add)
  if (kind === 'playwright') return playwright(JSON.parse(raw), add)
  // Retain complete records even if a worker died during the last test.
  for (const line of raw.split(/\r?\n/)) {
    const row = JSON.parse(line)
    if (row.complete) return
    add(row)
  }
  throw Error('Incomplete Node test report')
}

// Successful cases go only to the terminal. Keep the JSON useful for debugging.
export function formatResult(
  result,
  color = process.stdout.isTTY && !process.env.NO_COLOR,
) {
  const { suite, name, passed, message, cause, output } = result
  const label = passed ? 'PASS' : 'FAIL'
  const status = color ? `\x1b[${passed ? 32 : 31}m${label}\x1b[0m` : label
  const title = clean([suite, name].filter(Boolean).join(' › ')).replace(
    /\s+/g,
    ' ',
  )
  const line = status + '  ' + title
  if (passed) return line

  // A setup failure may have no structured error beyond the exit code.
  const diagnostic = output
    ?.split(/\r?\n/)
    .filter((s) => s.trim() && !/^\s*(?:>|npm warn |npm notice |at )/.test(s))
    .slice(-5)
    .join('\n')
  const detail = [
    message || 'Test failed',
    cause?.message || cause?.code,
    diagnostic,
  ]
    .filter(Boolean)
    .map(clean)
    .join('\n')
    .split(/\n\s*(?:at |Call log:|Trace log:)/)[0]
    .trim()
  const brief = detail.length > 1000 ? detail.slice(0, 1000) + '…' : detail
  return line + '\n  ' + brief.replace(/\r?\n/g, '\n  ')
}

export function createReport(work, destination = reportPath, emit = () => {}) {
  const report = {
    status: 'running',
    failedTests: [],
    failedSteps: [],
    steps: [],
  }
  function save() {
    const temp = work + '/last-run.tmp'
    const { status, currentStep, failedTests, failedSteps } = report
    const snapshot = { status, currentStep, failedTests, failedSteps }
    writeFileSync(temp, JSON.stringify(snapshot, null, 2) + '\n')
    renameSync(temp, destination)
  }
  save()
  return {
    report,
    start(name) {
      report.currentStep = name
      save()
    },
    finish(name, seconds, error, kind, file, tail) {
      delete report.currentStep
      const start = report.failedTests.length
      let unreadable
      if (kind) {
        try {
          readResults(file, kind, (record) => {
            if (record.passed) {
              emit({ suite: name, ...record })
              return
            }
            const failure = { suite: name, ...record }
            for (const key of ['message', 'stack']) {
              if (failure[key])
                failure[key] = clean(failure[key]).slice(0, 8000)
              else delete failure[key]
            }
            report.failedTests.push(failure)
            emit(failure)
          })
        } catch (e) {
          unreadable = e
        }
      }
      const failures = report.failedTests.length - start
      const failed = !!(error || unreadable || failures)
      if (unreadable || (!failures && error)) {
        const problem = {
          suite: name,
          message: clean(error?.message ?? 'Test results unavailable'),
          reportError: unreadable?.message,
          output: clean(tail).slice(-4000),
        }
        report.failedSteps.push(problem)
        emit(problem)
      }
      report.steps.push({
        name,
        status: failed ? 'FAIL' : 'PASS',
        seconds,
        failures,
        exitCode: error?.code ?? (error ? null : 0),
      })
      save()
      return !failed
    },
    complete() {
      report.status = report.steps.some((s) => s.status === 'FAIL')
        ? 'failed'
        : 'passed'
      save()
    },
  }
}
