import { renameSync, writeFileSync } from 'node:fs'
import { stripVTControlCharacters } from 'node:util'
import { prefix } from './node-failures.mjs'

export const reportPath = 'test-results/.last-run.json'
const clean = (value) => stripVTControlCharacters(String(value)).trim()
const colors = !!process.stdout.isTTY && !process.env.NO_COLOR
const paint = (text, code, color) =>
  color ? '\x1b[' + code + 'm' + text + '\x1b[0m' : text
const group = (name) => name.replace(/^test:/, '')
export const heading = (name, color = colors) =>
  '\n' + paint(group(name), 1, color)

function duration(ms) {
  if (!Number.isFinite(ms)) return ''
  if (ms < 1) return '<1 ms'
  return ms < 1000 ? Math.round(ms) + ' ms' : (ms / 1000).toFixed(2) + ' s'
}

export function summary(steps, color = colors) {
  const rows = steps.filter((row) => row.suite || row.status === 'FAIL')
  const width = Math.max(5, ...rows.map((row) => group(row.name).length))
  const row = (name, status, total, failed) =>
    [
      name.padEnd(width),
      status,
      String(total).padStart(5),
      String(failed).padStart(6),
    ].join('  ')
  const header = row('Group', 'Status', 'Total', 'Failed')
  return [
    '',
    'Summary',
    header,
    '─'.repeat(header.length),
    ...rows.map((r) =>
      row(
        group(r.name),
        paint(r.status, r.status === 'PASS' ? 32 : 31, color) + '  ',
        r.total,
        r.failures,
      ),
    ),
  ].join('\n')
}

export function formatResult(result, color = colors) {
  const { suite, name, passed, message, cause, output, ms } = result
  const title = clean(name || group(suite)).replace(/\s+/g, ' ')
  const time = duration(ms)
  const line =
    '  ' +
    paint((passed ? '✓ ' : '✗ ') + title, passed ? 32 : 31, color) +
    (time ? '  (' + time + ')' : '')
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
  return line + '\n    ' + brief.replace(/\r?\n/g, '\n    ')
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
    writeFileSync(
      temp,
      JSON.stringify(
        { status, currentStep, failedTests, failedSteps },
        null,
        2,
      ) + '\n',
    )
    renameSync(temp, destination)
  }
  save()
  function start(name) {
    const suite = name.startsWith('test:')
    report.currentStep = name
    save()
    let total = 0,
      failures = 0,
      issues = 0,
      complete = false,
      invalid = false
    function problem(row) {
      issues++
      report.failedSteps.push(row)
      emit(row)
      save()
    }
    function receive(line) {
      if (!line.startsWith(prefix)) return false
      let row
      try {
        row = JSON.parse(line.slice(prefix.length))
      } catch {
        invalid = true
        return true
      }
      if (complete || !row || (!row.complete && typeof row.name !== 'string')) {
        invalid = true
        return true
      }
      if (row.complete) {
        complete = true
        return true
      }
      row.suite = name
      if (row.issue) {
        problem({
          ...row,
          message: clean(row.message || 'Runner failed'),
          stack: clean(row.stack || '').slice(0, 8000),
        })
        return true
      }
      total++
      if (!row.passed) {
        failures++
        for (const key of ['message', 'stack']) {
          if (row[key]) row[key] = clean(row[key]).slice(0, 8000)
          else delete row[key]
        }
        report.failedTests.push(row)
        save()
      }
      emit(row)
      return true
    }
    function finish(error, tail = '') {
      delete report.currentStep
      const incomplete = suite && (!complete || invalid)
      if (incomplete || (error && !failures && !issues)) {
        problem({
          suite: name,
          message: clean(error?.message || 'Incomplete test report'),
          reportError: incomplete
            ? 'Missing or malformed test results'
            : undefined,
          output: clean(tail).slice(-4000),
        })
      }
      const failed = !!(error || failures || issues)
      report.steps.push({
        name,
        suite,
        status: failed ? 'FAIL' : 'PASS',
        total,
        failures,
      })
      save()
      return !failed
    }
    return { receive, finish }
  }
  return {
    report,
    start,
    complete() {
      report.status = report.steps.some((s) => s.status === 'FAIL')
        ? 'failed'
        : 'passed'
      save()
    },
  }
}
