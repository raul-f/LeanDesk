import { usePref } from '../../hooks/usePref'
import type { ReactNode } from 'react'
import { splitGoal } from './goalText'
import { I } from '../../components/art'
import type { Step } from '../../services/checking'
// Keep Lean's spelling, Unicode and line breaks. Only style standalone letters.
export function mathText(text: string) {
  return text
    .split(/(?<![\p{L}\p{M}\p{N}_'’])([\p{L}])(?![\p{L}\p{M}\p{N}_'’])/gu)
    .map((part, i) => (i % 2 ? <i key={i}>{part}</i> : part))
}
export function Context({ text }: { text: string }) {
  return (
    <div className="ctx">
      {text.split('\n').map((line, k) => {
        const j = line.indexOf(' : ')
        return j > 0 && !/^\s/.test(line) ? (
          <div key={k}>
            <span className="bound">{mathText(line.slice(0, j))}</span>
            <span className="colon"> : </span>
            <span>{mathText(line.slice(j + 3))}</span>
          </div>
        ) : (
          <div key={k}>{line}</div>
        )
      })}
    </div>
  )
}
export function Disclosure({
  kind,
  children,
}: {
  kind: 'context' | 'trace' | 'messages'
  children: ReactNode
}) {
  const [open, setOpen] = usePref(
    'expanded.' + kind,
    kind === 'trace' ? 'no' : 'yes',
  )
  return (
    <details
      className={kind}
      open={open === 'yes'}
      onToggle={(e) => {
        const next = e.currentTarget.open ? 'yes' : 'no'
        if (next !== open) setOpen(next)
      }}
    >
      {children}
    </details>
  )
}
export function Goal({
  goals,
  plain,
}: {
  goals: Step['goals']
  plain: boolean
}) {
  if (!goals)
    return (
      <p className="muted">
        Move the cursor into a tactic proof, for example just after{' '}
        <code>by</code>. Messages for the file appear below.
      </p>
    )
  if (!goals.length)
    return (
      <div className="goal">
        <strong className="row">
          <I n="check" />
          No goals at this position
        </strong>
      </div>
    )
  if (plain) return <pre>{goals.join('\n\n')}</pre>
  return (
    <>
      {goals.map((text, i) => {
        const { branch, ctx: local, target } = splitGoal(text)
        if (target === null) return <pre key={i}>{text}</pre>
        return (
          <section key={i} className="proof">
            <div className="goal">
              <div className="caption spread">
                <span className="row">
                  <I n="target" />
                  {i === 0 ? 'Current goal' : 'Goal ' + (i + 1)}
                </span>
                {goals.length > 1 && (
                  <small>
                    {i + 1} of {goals.length}
                  </small>
                )}
              </div>
              {branch && <div className="branch">{branch}</div>}
              <div className="formula">
                <span className="turn">⊢</span>
                <span>{mathText(target)}</span>
              </div>
            </div>
            {local && (
              <Disclosure kind="context">
                <summary>
                  <I n="down" />
                  Hypotheses &amp; variables
                </summary>
                <Context text={local} />
              </Disclosure>
            )}
          </section>
        )
      })}
    </>
  )
}
