import assert from 'node:assert/strict'
import { examples } from './catalog.mjs'
import { point } from './harness.mjs'

export async function exercise(t, withDesk) {
  await withDesk(async (post) => {
    for (const { id, name, text } of examples) {
      await t.test(name, async () => {
        async function inspect(source) {
          const { token } = await post('sync', { text: source })
          const { messages } = await post('diagnostics', { token })
          const position = (fragment) => ({ token, ...point(source, fragment) })
          return {
            token,
            messages,
            goal: async (fragment) =>
              (await post('goal', position(fragment))).goals,
            trace: (fragment) => post('trace', position(fragment)),
          }
        }
        function clean(doc) {
          assert.deepEqual(
            doc.messages.filter((m) => m.severity <= 2),
            [],
          )
        }
        function errorAt(doc, pattern, fragment) {
          const errors = doc.messages.filter((m) => m.severity === 1)
          assert.equal(errors.length, 1, JSON.stringify(doc.messages))
          assert.match(errors[0].message, pattern)
          assert.equal(errors[0].range.start.line, point(text, fragment).line)
        }
        async function repaired(source, lastTactic) {
          const fixed = await inspect(source)
          clean(fixed)
          assert.deepEqual(await fixed.goal(lastTactic), [])
          assert.deepEqual(
            (await fixed.trace(lastTactic)).steps.at(-1)?.goals,
            [],
          )
          await post('diagnostics', { token: doc.token }, 412)
          return fixed
        }
        const doc = await inspect(text)
        const { goal, trace, messages } = doc
        const last = text.trimEnd().split('\n').at(-1)
        if (+id <= 16) clean(doc)
        if (+id <= 14 && id !== '04') {
          assert.deepEqual(await goal(last), [])
          const rows = await trace(last)
          assert.equal(rows.active, rows.steps.length - 1)
          assert.deepEqual(rows.steps.at(-1)?.goals, [])
        }
        switch (id) {
          case '01': {
            const row = await trace('  rw [hx]')
            assert.deepEqual(
              row.steps.map((s) => s.source),
              ['by', 'rw [hx]', 'rw [hy]'],
            )
            assert.equal(row.active, 1)
            assert.deepEqual(row.steps[1].goals, await goal('  rw [hx]'))
            assert.ok(row.steps[1].goals[0].endsWith("⊢ (x', y) = (x', y')"))
            break
          }
          case '02': {
            assert.match((await goal('  rw [← h]'))[0], /⊢ f \(g a\) = c/)
            const changed = await inspect(text.replace('rw [← h]', 'rw [h]'))
            assert.ok(changed.messages.some((m) => m.severity === 1))
            await post('trace', { token: doc.token, ...point(text, last) }, 412)
            const restored = await inspect(text)
            clean(restored)
            assert.deepEqual(await restored.goal(last), [])
            break
          }
          case '03':
            assert.match(
              (
                await post('hover', {
                  token: doc.token,
                  ...point(text, '  exact u x '),
                })
              ).contents.value,
              /hx : P x/,
            )
            assert.match((await goal('  intro x hx'))[0], /hx : P x\n⊢ R x/)
            assert.match((await goal('  apply v'))[0], /⊢ Q x/)
            break
          case '04':
            assert.equal(await goal(last), null)
            assert.deepEqual((await trace(last)).steps, [])
            break
          case '05': {
            const rows = (await trace('  constructor')).steps
            assert.deepEqual(
              rows.map((s) => s.goals.length),
              [1, 2, 1, 0],
            )
            assert.match(rows[2].goals[0], /⊢ P$/)
            break
          }
          case '06': {
            const inner = await trace('\n    exact congrArg f h')
            const outer = await trace(last)
            assert.deepEqual(
              inner.steps.map((s) => s.source),
              ['by', 'exact congrArg f h'],
            )
            assert.equal(outer.total, 3)
            assert.match(outer.steps[1].goals[0], /h' : f a = f b/)
            break
          }
          case '07':
            assert.deepEqual(
              (await trace(last)).steps.map((s) => s.source),
              ['by', 'constructor <;> assumption'],
            )
            break
          case '08': {
            const row = await trace(':= by constructor')
            assert.equal(row.active, 1)
            assert.deepEqual(
              row.steps.map((s) => s.goals.length),
              [1, 2, 1, 0],
            )
            for (const [i, step] of row.steps.entries()) {
              const { line, character } = step
              const next = await post('trace', {
                token: doc.token,
                line,
                character,
              })
              assert.equal(next.active, i)
              assert.ok(
                text
                  .split('\n')
                  [line].slice(0, character)
                  .endsWith(step.source),
              )
            }
            break
          }
          case '09':
            assert.deepEqual(
              (await trace('by constructor; exact fake')).steps,
              [],
            )
            assert.deepEqual(
              (await trace(last)).steps.map((s) => s.source),
              ['by', 'rfl'],
            )
            break
          case '10':
            assert.equal((await trace('  exact h.symm')).total, 2)
            assert.equal((await trace('  exact h.symm\n')).total, 0)
            assert.equal((await trace(last)).total, 3)
            break
          case '11': {
            const g = (await goal('  refine ⟨x₀, ?_⟩'))[0]
            assert.match(g, /x₀ : α/)
            assert.match(g, /⊢ P x₀/)
            break
          }
          case '12': {
            const branches = await goal('  induction n')
            assert.equal(branches.length, 2)
            assert.match(branches[0], /case zero/)
            assert.match(branches[1], /case succ/)
            assert.match(
              (await goal('  case succ m ih =>'))[0],
              /ih : 0 \+ m = m/,
            )
            break
          }
          case '13': {
            const target = (await goal('  rw [first]'))[0].split('⊢').at(-1)
            assert.match(
              target,
              /rotation intermediatePoint[\s\S]+rotation finalPoint/,
            )
            break
          }
          case '14': {
            const first = await trace(':= by')
            const end = await trace(last)
            assert.deepEqual(
              [first.total, first.start, first.steps.length, first.active],
              [84, 0, 80, 0],
            )
            assert.deepEqual(
              [end.total, end.start, end.steps.length, end.active],
              [84, 4, 80, 79],
            )
            assert.deepEqual(first.steps.slice(4), end.steps.slice(0, 76))
            break
          }
          case '15': {
            const info = messages
              .filter((m) => m.severity === 3)
              .sort((a, b) => a.range.start.line - b.range.start.line)
            assert.deepEqual(
              info.map((m) => m.range.start.line),
              ['#check', '#eval', '#print'].map((k) => point(text, k).line),
            )
            assert.match(info[0].message, /deskDiagonal/)
            assert.equal(info[1].message.trim(), '[1, 4, 9, 16]')
            assert.match(info[2].message, /does not depend on any axioms/)
            break
          }
          case '16': {
            const original = await post('load')
            let base = original.digest
            async function save(source, value, kind = 'manual') {
              base = (await post('save', { base, text: source, kind })).digest
              const fresh = await inspect(source)
              clean(fresh)
              assert.deepEqual(
                fresh.messages.map((m) => m.message.trim()),
                [String(value)],
              )
              assert.equal((await post('load')).text, source)
            }
            for (const n of [4, 7, 9, 12])
              await save(text.replace('(3, 4)', '(3, ' + n + ')'), n + 1)
            if (original.storage === 'postgres') {
              assert.deepEqual(await post('history'), [])
              await post('save', { text, base: original.digest }, 409)
              await save(text.replace('(3, 4)', '(3, 7)'), 8, 'restore')
              break
            }
            const history = await post('history')
            const earlier = await post('revision', { name: history[1].name })
            assert.equal(earlier.text, text.replace('(3, 4)', '(3, 7)'))
            await save(earlier.text, 8, 'restore')
            const latest = (await post('history'))[0]
            assert.equal(
              (await post('revision', { name: latest.name })).text,
              text.replace('(3, 4)', '(3, 12)'),
            )
            break
          }
          case '17': {
            assert.deepEqual(await goal('  sorry'), [])
            assert.equal(messages.filter((m) => m.severity === 1).length, 0)
            assert.ok(
              messages.some((m) => m.severity === 2 && /sorry/.test(m.message)),
            )
            assert.ok(
              messages.some(
                (m) => m.severity === 3 && /sorryAx/.test(m.message),
              ),
            )
            const fixed = await repaired(
              text.replace('  sorry', '  exact h.symm'),
              '  exact h.symm',
            )
            assert.ok(
              fixed.messages.some((m) =>
                /does not depend on any axioms/.test(m.message),
              ),
            )
            break
          }
          case '18':
            errorAt(doc, /type mismatch/i, '  exact h')
            await repaired(
              text.replace('  exact h', '  exact h.symm'),
              '  exact h.symm',
            )
            break
          case '19':
            errorAt(doc, /expected '\]'/, text)
            await repaired(text.trimEnd() + ']\n', '  rw [h]')
            break
          case '20': {
            errorAt(doc, /missingLength/, 'missingLength xs')
            assert.deepEqual(await goal('  rfl'), [])
            const before = await trace('  rfl')
            const fixed = await repaired(
              text.replace('missingLength xs', 'List.length xs'),
              '  rfl',
            )
            assert.deepEqual(await fixed.trace('  rfl'), before)
            break
          }
          default:
            assert.fail('Missing assertions for ' + id)
        }
      })
    }
  })
}
