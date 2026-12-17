import { useEffect, useState, useRef } from 'react'
import { api } from '../../services/api'
import type { Step } from '../../services/session'
import type { Point, Output } from '@leandesk/shared'
import { I } from '../../components/art'
import styles from './Timeline.module.css'
type Trace = Output<'trace'>
type Props = {
  fallback: React.ReactNode
  trace: ReturnType<typeof useTrace>
  plain: boolean
  jump: (p: Point) => void
  issues: boolean
}
function split(s: string) {
  const i = s.lastIndexOf('\n⊢ ')
  if (i >= 0) return { target: s.slice(i + 3), ctx: s.slice(0, i) }
  if (s.startsWith('⊢ ')) return { target: s.slice(2), ctx: '' }
  return { target: null, ctx: s }
}
// Highlight a single changed token only. Never reinterpret the mathematical text.
function change(now: string, prev?: string | null) {
  if (!prev || prev === now) return now
  const tokens = (s: string) => s.match(/[\p{L}\p{M}\p{N}_'’]+|\s+|./gu) ?? []
  const a = tokens(prev),
    b = tokens(now)
  if (a.length !== b.length) return now
  const diff = b.flatMap((x, i) => (x !== a[i] ? [i] : []))
  if (diff.length !== 1) return now
  const i = diff[0]
  return (
    <>
      {b.slice(0, i).join('')}
      <mark>{b[i]}</mark>
      {b.slice(i + 1).join('')}
    </>
  )
}
// Keep the last timeline mounted across cursor moves. Associate each response
// with the exact step it describes, including its Lean document token.
export function useTrace(step: Step | undefined, moving: boolean) {
  const [result, setResult] = useState<{
    step: Step
    data?: Trace
    error?: string
  }>()
  const current = result?.step.token === step?.token ? result : undefined
  const settled = !!step && current?.step === step
  useEffect(() => {
    if (!step) {
      setResult(undefined)
      return
    }
    if (moving || settled) return
    const controller = new AbortController()
    const { token, line, character } = step
    api('trace', { token, line, character }, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setResult({ step, data })
      })
      .catch((e) => {
        if (!controller.signal.aborted) setResult({ step, error: e.message })
      })
    return () => controller.abort()
  }, [step, moving, settled])
  return {
    data: current?.data,
    shown: current?.data ? current.step : step,
    error: settled ? current?.error : '',
    retry: () => setResult(undefined),
  }
}

export function Timeline({ trace, plain, jump, issues, fallback }: Props) {
  const { data, error, retry } = trace
  const selected = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const b = selected.current,
      scroller = b?.closest('.scroll')
    if (!b || !scroller) return
    const p = b.getBoundingClientRect(),
      s = scroller.getBoundingClientRect()
    if (p.top < s.top || p.bottom > s.bottom)
      scroller.scrollTop += p.top - s.top - 16
  }, [data, plain])
  if (!data)
    return (
      <>
        <div className={'row spread ' + styles.caution} role="status">
          {error ? (
            <>
              <span className="alarm">{error}</span>
              <button className="ui tool" onClick={retry}>
                Retry Trace
              </button>
            </>
          ) : (
            <span className="muted">Preparing Trace…</span>
          )}
        </div>
        {fallback}
      </>
    )
  if (!data.steps.length)
    return (
      <p className="muted">
        Place the cursor in a <code>by</code> proof to see its steps. If the
        syntax is incomplete, check Messages or use Goal.
      </p>
    )
  const contexts =
    data.steps[data.active].goals?.map((g) => split(g).ctx).filter(Boolean) ??
    []
  return (
    <div className={styles.timeline}>
      {issues && (
        <p className={'alarm ' + styles.caution}>
          This file has errors or warnings. Review Messages before relying on
          the trace.
        </p>
      )}
      {data.total > data.steps.length && (
        <p className="muted">
          Steps {data.start + 1}–{data.start + data.steps.length} of{' '}
          {data.total}. Move the cursor to see other steps.
        </p>
      )}
      <ol aria-label="Proof steps">
        {data.steps.map((r, i) => {
          const active = data.active === i
          const previous = data.steps[i - 1]?.goals
          const prev =
            previous?.length === 1 ? split(previous[0]).target : undefined
          const title = r.source.replace(/\s+/g, ' ')
          return (
            <li key={r.lineStart + ':' + i}>
              <button
                className={'ui ' + styles.stop}
                aria-current={active ? 'step' : undefined}
                ref={active ? selected : undefined}
                title={'Inspect ' + title}
                onClick={() => jump(r)}
              >
                <span className={styles.ordinal}>{data.start + i + 1}</span>
                <span className={styles.card}>
                  <span className="row spread">
                    <code>{title}</code>
                    <small>Line {r.lineStart + 1}</small>
                  </span>
                  {r.goals === null ? (
                    <span className={styles.unavailable}>
                      No state available
                    </span>
                  ) : r.goals.length === 0 ? (
                    <span className={'row ' + styles.finish}>
                      {!issues && <I n="check" />}No goals here
                    </span>
                  ) : (
                    r.goals.map((g, n) => {
                      const { target, ctx } = split(g)
                      const branch = ctx.startsWith('case ')
                        ? ctx.split('\n')[0]
                        : ''
                      return plain || target === null ? (
                        <span className={'mono ' + styles.raw} key={n}>
                          {g}
                        </span>
                      ) : (
                        <span className={styles.result} key={n}>
                          {branch && <small>{branch}</small>}
                          <span className="formula">
                            <span className="turn">⊢</span>
                            {change(
                              target,
                              r.goals?.length === 1 ? prev : null,
                            )}
                          </span>
                        </span>
                      )
                    })
                  )}
                </span>
              </button>
            </li>
          )
        })}
      </ol>
      {!plain && contexts.length > 0 && (
        <details>
          <summary>
            Hypotheses &amp; variables · Step {data.start + data.active + 1}
          </summary>
          <pre className="ctx">{contexts.join('\n\n')}</pre>
        </details>
      )}
    </div>
  )
}
