import { useEffect, useRef, useState } from 'react'
import { initial, start } from '../../services/session'
import { api } from '../../services/api'

export function useWorksheet() {
  const box = useRef<HTMLDivElement>(null)
  const session = useRef<ReturnType<typeof start> | null>(null)
  const [v, set] = useState(initial)
  const [history, setHistory] = useState(false)
  const [fatal, setFatal] = useState('')
  useEffect(() => {
    let active = true
    const current = box.current!
    if (!session.current)
      api('load')
        .then((f) => {
          if (!active) return
          session.current = start(current, f, set)
          if (session.current.drafts.length) setHistory(true)
        })
        .catch((e) => {
          if (active) setFatal(e.message)
        })
    return () => {
      active = false
      // Fast Refresh reruns effects on the same mounted editor.
      if (!current.isConnected) {
        session.current?.dispose()
        session.current = null
      }
    }
  }, [])
  useEffect(() => {
    document.title = (v.dirty ? '• ' : '') + 'Workspace.lean · Learning Lean'
  }, [v.dirty])

  return { box, session, v, history, setHistory, fatal }
}
