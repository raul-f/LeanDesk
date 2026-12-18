import { splitGoal } from './goalText'
import { I } from '../../components/art'
import type { Step } from '../../services/checking'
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
                {i === 0 ? 'Current goal' : 'Goal ' + (i + 1)}
                <small>
                  {i + 1} of {goals.length}
                </small>
              </div>
              {branch && <div className="branch">{branch}</div>}
              <div className="formula">
                <span className="turn">⊢</span>
                {target}
              </div>
            </div>
            {local && (
              <details open>
                <summary>Hypotheses &amp; variables</summary>
                <div className="ctx">
                  {local.split('\n').map((line, k) => {
                    const j = line.indexOf(' : ')
                    return (
                      <div key={k}>
                        {j > 0 ? (
                          <>
                            <span className="bound">{line.slice(0, j)}</span>
                            {line.slice(j)}
                          </>
                        ) : (
                          line
                        )}
                      </div>
                    )
                  })}
                </div>
              </details>
            )}
          </section>
        )
      })}
    </>
  )
}
