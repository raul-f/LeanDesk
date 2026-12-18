import { useEffect, useRef, useState } from 'react'
import { localSettings } from '../../services/preferences'
import { initial, start } from '../../services/session'
import { api, explain } from '../../services/api'
import type { Board } from '@leandesk/shared'

// Never use a sessionStorage identity for a lease. A duplicated browser tab
// can inherit a copy of that storage, including a previous owner's identity.
const client = crypto.randomUUID()

export function useWorksheet() {
  const box = useRef<HTMLDivElement>(null)
  const session = useRef<ReturnType<typeof start> | null>(null)
  const [v, set] = useState(initial)
  const [panel, setPanel] = useState<'actions' | 'take' | 'trash' | 'rename'>()
  const [history, setHistory] = useState(false)
  const [fatal, setFatal] = useState('')
  const [refresh, reopen] = useState(0)
  const takeover = useRef<Board | undefined>(undefined)
  async function take() {
    if (!v.board || v.board.writer) return
    try {
      takeover.current = await api('access', {
        mode: 'take',
        client,
        generation: v.board.generation,
      })
      reopen((x) => x + 1)
    } catch (e) {
      set((old) => ({
        ...old,
        tabError: explain(e) + ' Refresh to review the current Playground.',
      }))
    }
  }
  useEffect(() => {
    let active = true
    const current = box.current!
    async function open() {
      const f = await api('load')
      if (!active) return
      let board: Board | undefined
      if (f.storage === 'postgres') {
        board =
          takeover.current ??
          (await api('access', {
            mode: 'open',
            client,
            seed: localSettings().appearance,
          }))
        takeover.current = undefined
        if (!active) return
        if (!board.preferences)
          throw Error(
            'Settings unavailable. Check the LeanDesk server version.',
          )
        // The active tab can change between the read-only probe and the claim.
        const row = board.tabs.find((t) => t.id === board!.active)
        if (f.id !== board.active || row?.digest !== f.digest)
          Object.assign(f, await api('read', { id: board.active }), {
            id: board.active,
          })
      }
      if (!active) return
      session.current?.dispose()
      session.current = start(
        current,
        f,
        set,
        board ? { board, client, review: () => setHistory(true) } : undefined,
      )
      setFatal('')
      setHistory(!!session.current.drafts.length && (!board || board.writer))
    }
    open().catch((e) => {
      if (active) setFatal(explain(e))
    })
    return () => {
      active = false
      if (!current.isConnected) {
        session.current?.dispose()
        session.current = null
      }
    }
  }, [refresh])
  useEffect(() => {
    const title =
      v.board?.tabs.find((t) => t.id === v.board?.active)?.title ??
      'Workspace.lean'
    document.title =
      (v.dirty || v.unsaved?.length ? '• ' : '') + title + ' · LeanDesk'
  }, [v.dirty, v.board, v.unsaved])

  return { box, session, v, history, setHistory, fatal, take, panel, setPanel }
}
