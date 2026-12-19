import { expect, it } from 'vitest'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createReport, formatResult } from '../../scripts/test-report.mjs'

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'LeanDesk reports α '))
  const output = join(dir, '.last-run.json')
  const file = join(dir, 'suite.json')
  return {
    dir,
    file,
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
    writeFileSync(f.file, p.stdout)
    const lines = []
    const run = f.create((row) => lines.push(formatResult(row, false)))
    run.finish('test:lean', 1, Error('exit 1'), 'node', f.file, '')
    run.complete()
    expect(lines.map((line) => line.split('\n')[0])).toEqual([
      'FAIL  test:lean › a group › α',
      'PASS  test:lean › a group › passes',
      'FAIL  test:lean › a group › β',
      'PASS  test:lean › more › other',
    ])
    expect(lines[2]).toContain('bad value\n  read failed')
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
it('retains earlier failures across suites, strips terminal escapes and resets on rerun', () => {
  const f = fixture()
  try {
    const lines = []
    const run = f.create((row) => lines.push(formatResult(row, true)))
    const fail = Error('exit 1')
    writeFileSync(
      f.file,
      JSON.stringify({
        testResults: [
          {
            name: 'alpha.ts',
            assertionResults: [
              {
                status: 'failed',
                fullName: 'unit α',
                location: { line: 7 },
                failureMessages: ['\x1b[31mwrong\x1b[0m\n   at example'],
              },
              { status: 'passed', fullName: 'terminal only' },
            ],
          },
        ],
      }),
    )
    run.finish('test:unit', 1, fail, 'vitest', f.file, '')
    run.start('test:browser')
    expect(f.read().failedTests[0]).toMatchObject({ message: 'wrong', line: 7 })
    const spec = {
      title: 'click',
      file: 'screen.spec.ts',
      line: 3,
      tests: [
        { status: 'flaky' },
        { status: 'expected', results: [{ status: 'passed' }] },
        { status: 'skipped', results: [{ status: 'skipped' }] },
        {
          status: 'unexpected',
          results: [
            {
              status: 'timedOut',
              error: { message: 'timeout' },
              attachments: [{ path: 'screenshot.png' }],
            },
          ],
        },
      ],
    }
    writeFileSync(
      f.file,
      JSON.stringify({
        config: { rootDir: process.cwd() },
        suites: [{ specs: [], suites: [{ title: 'tabs', specs: [spec] }] }],
      }),
    )
    run.finish('test:browser', 1, fail, 'playwright', f.file, '')
    run.finish('test:db', 1, undefined, undefined, undefined, '')
    run.complete()
    expect(f.read().failedTests.map((t) => t.name)).toEqual([
      'unit α',
      'tabs › click',
    ])
    expect(lines).toEqual([
      '\x1b[31mFAIL\x1b[0m  test:unit › unit α\n  wrong',
      '\x1b[32mPASS\x1b[0m  test:unit › terminal only',
      '\x1b[32mPASS\x1b[0m  test:browser › tabs › click',
      '\x1b[31mFAIL\x1b[0m  test:browser › tabs › click\n  timeout',
    ])
    expect(f.read().failedTests[1].artifacts).toEqual(['screenshot.png'])
    expect(f.read().status).toBe('failed')
    expect(f.read()).not.toHaveProperty('steps')
    expect(run.report.steps.map((step) => step.status)).toEqual([
      'FAIL',
      'FAIL',
      'PASS',
    ])
    const next = f.create()
    next.finish('check', 1, undefined, undefined, undefined, '')
    next.complete()
    expect(f.read()).toEqual({
      status: 'passed',
      failedTests: [],
      failedSteps: [],
    })
  } finally {
    f.dispose()
  }
})
it('reports startup failures and partial reporter output even without a named test', () => {
  const f = fixture()
  try {
    const lines = []
    const run = f.create((row) => lines.push(formatResult(row, false)))
    run.finish(
      'build',
      1,
      Error('exit 1'),
      undefined,
      undefined,
      'error building client',
    )
    writeFileSync(f.file, '{"name":"first failure"}\n{"nam')
    run.finish(
      'test:db',
      1,
      Error('stopped'),
      'node',
      f.file,
      'lost connection',
    )
    run.complete()
    expect(lines[0]).toBe('FAIL  build\n  exit 1\n  error building client')
    expect(f.read().failedSteps.map((s) => s.suite)).toEqual([
      'build',
      'test:db',
    ])
    expect(f.read().failedSteps[0].output).toBe('error building client')
    expect(f.read().failedTests[0].name).toBe('first failure')
    expect(f.read().status).toBe('failed')
  } finally {
    f.dispose()
  }
})
