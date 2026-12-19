import { expect, it, vi } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { packet, prefix } from '../../scripts/node-failures.mjs'
import LiveReporter from '../../scripts/live-reporter.mjs'
import { stripVTControlCharacters } from 'node:util'
import {
  createReport,
  formatResult,
  summary,
  heading,
} from '../../scripts/test-report.mjs'

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'LeanDesk reports α '))
  const output = join(dir, '.last-run.json')
  return {
    dir,
    read: () => JSON.parse(readFileSync(output, 'utf8')),
    create: (emit) => createReport(dir, output, emit),
    dispose: () => rmSync(dir, { recursive: true, force: true, maxRetries: 4 }),
  }
}
it('records all failing Node children without counting their parent again', () => {
  const f = fixture()
  try {
    const source = join(f.dir, 'sample.mjs')
    writeFileSync(
      source,
      `import test from 'node:test'
  import assert from 'node:assert/strict'
  test('a group', async t=>{
   await t.test('α',()=>assert.equal(1,2))
   await t.test('passes',()=>{})
   await t.test('β',()=>{throw Error('bad value',{cause:Object.assign(Error('read failed'),{code:'ECONNRESET'})})})
  })
  test('more',async t=>{
    await t.test('other',()=>{})
    await t.test('omitted',{skip:true},()=>{})
  })`,
    )
    const p = spawnSync(
      process.execPath,
      ['--test', '--test-reporter=./scripts/node-failures.mjs', source],
      { encoding: 'utf8' },
    )
    expect(p.status).toBe(1)
    const lines = []
    const run = f.create((row) => lines.push(formatResult(row, false)))
    const step = run.start('test:lean')
    for (const line of p.stdout.split('\n')) step.receive(line)
    step.finish(Error('exit 1'))
    run.complete()
    expect(lines.map((line) => line.split('  (')[0])).toEqual([
      '  ✗ a group › α',
      '  ✓ a group › passes',
      '  ✗ a group › β',
      '  ✓ more › other',
    ])
    expect(lines.every((line) => /\(.+ ms\)|\(.+ s\)/.test(line))).toBe(true)
    expect(run.report.steps[0]).toMatchObject({
      total: 4,
      failures: 2,
      status: 'FAIL',
    })
    expect(lines[2]).toContain('bad value\n    read failed')
    const report = f.read()
    expect(report.failedTests.map((t) => t.name)).toEqual([
      'a group › α',
      'a group › β',
    ])
    expect(report.failedTests[1]).toMatchObject({
      suite: 'test:lean',
      message: 'bad value',
      cause: { code: 'ECONNRESET', message: 'read failed' },
      line: 6,
    })
    expect(report.failedSteps).toHaveLength(0)
  } finally {
    f.dispose()
  }
})
it('streams individual results, saves only failures and summarizes completed cases', () => {
  const f = fixture()
  try {
    const lines = []
    const run = f.create((row) => lines.push(formatResult(row, true)))
    run.start('build').finish()
    const unit = run.start('test:unit')
    expect(heading('test:unit', false)).toBe('\nunit')
    expect(unit.receive('ordinary output')).toBe(false)
    unit.receive(
      packet({
        name: 'unit α',
        ms: 8.3,
        passed: false,
        message: '\x1b[31mwrong\x1b[0m',
        stack: 'wrong\n at test',
      }),
    )
    expect(lines).toEqual(['  \x1b[31m✗ unit α\x1b[0m  (8 ms)\n    wrong'])
    expect(f.read().failedTests[0]).toMatchObject({
      message: 'wrong',
      stack: 'wrong\n at test',
      ms: 8.3,
    })
    unit.receive(packet({ name: 'other', ms: 0.14, passed: true }))
    unit.receive(packet({ complete: true }))
    unit.finish(Error('exit 1'))
    const browser = run.start('test:browser')
    browser.receive(packet({ name: 'click', passed: true, ms: 1780 }))
    browser.receive(packet({ complete: true }))
    browser.finish()
    run.complete()
    expect(lines.slice(1)).toEqual([
      '  \x1b[32m✓ other\x1b[0m  (<1 ms)',
      '  \x1b[32m✓ click\x1b[0m  (1.78 s)',
    ])
    const table = summary(run.report.steps, true)
    expect(table).toContain('\x1b[31mFAIL\x1b[0m')
    expect(table).toContain('\x1b[32mPASS\x1b[0m')
    expect(stripVTControlCharacters(table)).toBe(
      summary(run.report.steps, false),
    )
    expect(
      stripVTControlCharacters(table)
        .trim()
        .split('\n')
        .map((r) => r.trim().split(/ +/))
        .slice(3),
    ).toEqual([
      ['unit', 'FAIL', '2', '1'],
      ['browser', 'PASS', '1', '0'],
    ])
    expect(f.read().failedTests.map((t) => t.name)).toEqual(['unit α'])
    expect(f.read().status).toBe('failed')
    expect(f.read()).not.toHaveProperty('steps')
    const next = f.create()
    next.start('check').finish()
    next.complete()
    expect(f.read()).toEqual({
      status: 'passed',
      failedSteps: [],
      failedTests: [],
    })
  } finally {
    f.dispose()
  }
})

it('keeps source locations, errors and artifacts, skipping pending tests and intermediate retries', () => {
  const rows = []
  const reporter = new LiveReporter()
  const out = vi.spyOn(process.stdout, 'write').mockImplementation((line) => {
    if (line.startsWith(prefix))
      rows.push(JSON.parse(line.slice(prefix.length)))
    return true
  })
  try {
    const unit = {
      fullName: 'unit α',
      module: { moduleId: join(process.cwd(), 'unit.ts') },
      location: { line: 7 },
      diagnostic: () => ({ duration: 10 }),
      result: () => ({ state: 'failed', errors: [Error('wrong')] }),
    }
    reporter.onTestCaseResult(unit)
    reporter.onTestCaseResult({ ...unit, result: () => ({ state: 'skipped' }) })
    const result = {
      duration: 23,
      status: 'timedOut',
      retry: 0,
      errors: [Error('timeout')],
      attachments: [{ path: join(process.cwd(), 'screenshot.png') }],
    }
    const test = {
      location: { file: join(process.cwd(), 'screen.spec.ts'), line: 3 },
      titlePath: () => ['', '', 'screen.spec.ts', 'tabs', 'click'],
      results: [result],
      retries: 1,
      expectedStatus: 'passed',
    }
    reporter.onTestEnd(test, result)
    const retry = { ...result, retry: 1, duration: 40 }
    test.results.push(retry)
    reporter.onTestEnd(test, retry)
    reporter.onEnd()
  } finally {
    out.mockRestore()
  }
  expect(rows).toHaveLength(3)
  expect(rows[0]).toMatchObject({
    name: 'unit α',
    file: 'unit.ts',
    line: 7,
    ms: 10,
    message: 'wrong',
  })
  expect(rows[1]).toMatchObject({
    name: 'tabs › click',
    file: 'screen.spec.ts',
    line: 3,
    message: 'timeout',
    ms: 63,
    artifacts: ['screenshot.png'],
  })
  expect(rows[2]).toEqual({ complete: true })
})

it('reports interrupted output and setup problems without inventing failed tests', () => {
  const f = fixture()
  try {
    const lines = []
    const run = f.create((row) => lines.push(formatResult(row, false)))
    run.start('build').finish(Error('exit 1'), 'error building client')
    const db = run.start('test:db')
    db.receive(
      packet({ name: 'first failure', message: 'lost connection', ms: 10 }),
    )
    db.receive(prefix + '{"nam')
    db.finish(Error('stopped'))
    run.start('test:mathlib').finish(Error('missing docker'))
    run.complete()
    expect(lines[0]).toBe('  ✗ build\n    exit 1\n    error building client')
    expect(f.read().failedSteps.map((s) => s.suite)).toEqual([
      'build',
      'test:db',
      'test:mathlib',
    ])
    expect(f.read().failedTests[0].name).toBe('first failure')
    expect(run.report.steps.at(-1)).toMatchObject({
      total: 0,
      failures: 0,
      status: 'FAIL',
    })
    expect(f.read().status).toBe('failed')
  } finally {
    f.dispose()
  }
})
