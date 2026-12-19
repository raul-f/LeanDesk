import type { Pool, PoolClient } from 'pg'
import {
  worksheet,
  startingText,
  savedSettings,
  maxLimit,
  type Board,
  type Output,
  type Credentials,
  type Input,
} from '@leandesk/shared'
import { readSettings, writeSettings } from './preferences'
import { capture, inspect, replace } from './archive'
import type { backups } from './backups'
import { problem } from '../problem'

type State = {
  active: string
  revision: string
  writer: string | null
  generation: string
  live: boolean
}
const denied = () =>
  problem(
    409,
    'Editing rights changed. Review unsaved drafts before reloading.',
  )
const changed = () =>
  problem(409, 'The worksheet list changed. Refresh to review the latest copy.')
const unavailable = () =>
  problem(503, 'PostgreSQL unavailable. Check Docker and the database service.')

// Migration 002 stores a deadline, not the last renewal time. Keep this
// fixed interval in sync for both issuing and dating a lease.
const leaseDuration = "interval '30 seconds'"
const lifetime = `clock_timestamp()+${leaseDuration}`

export async function expirePriorLease(db: PoolClient, workspace: string) {
  // PostgreSQL may have stopped before the app could expire its lease.
  // Compare on the database clock and leave post-restart renewals alone.
  await db.query(
    `UPDATE playground_state SET lease_until=clock_timestamp()
     WHERE workspace_id=$1 AND lease_until>clock_timestamp()
       AND lease_until-${leaseDuration} < pg_postmaster_start_time()`,
    [workspace],
  )
}

export function playground(
  pool: Pool,
  workspace: string,
  copies: ReturnType<typeof backups>,
) {
  // Take the same lock before inspecting a lease, a document revision or tab
  // order. A takeover cannot commit between validation and the actual write.
  async function transaction<T>(
    run: (db: PoolClient, state: State) => Promise<T>,
    after?: (result: T) => boolean,
    review = false,
  ) {
    const db = await pool.connect().catch(() => {
      throw unavailable()
    })
    let broken = false
    const disconnect = () => {
      broken = true
    }
    db.on('error', disconnect)
    try {
      await db.query('BEGIN')
      const {
        rows: [state],
      } = await db.query<State>(
        `SELECT active_document_id AS active,revision,writer,generation,
        coalesce(lease_until>clock_timestamp(),false) AS live
        FROM playground_state WHERE workspace_id=$1 FOR UPDATE`,
        [workspace],
      )
      if (!state) throw changed()
      const result = await run(db, state)
      await db.query('COMMIT')
      // Only back up committed changes. A routine backup failure cannot
      // turn a successful save into a lost acknowledgement.
      if (after?.(result) && copies.due(review)) {
        try {
          await db.query('BEGIN')
          await db.query(
            'SELECT 1 FROM playground_state WHERE workspace_id=$1 FOR UPDATE',
            [workspace],
          )
          await copies.automatic(db, new Date(), review)
          await db.query('COMMIT')
        } catch {
          await db.query('ROLLBACK').catch(disconnect)
          copies.info.warning =
            'Automatic backup unavailable. Editing can continue.'
        }
      }
      return result
    } catch (e) {
      await db.query('ROLLBACK').catch(disconnect)
      if (e instanceof Error && 'status' in e) throw e
      throw unavailable()
    } finally {
      db.off('error', disconnect)
      db.release(broken)
    }
  }
  function owns(s: State, auth: Credentials) {
    return s.writer === auth.client && s.generation === auth.generation
  }
  function requireWriter(s: State, auth: Credentials) {
    if (!owns(s, auth)) throw denied()
    if (!s.live)
      throw problem(423, 'Editing lease expired. Waiting for renewal.')
  }
  async function snapshot(
    db: PoolClient,
    s: State,
    writer: boolean,
  ): Promise<Board> {
    const { rows } = await db.query<
      Board['tabs'][number] & { expires: Date | null }
    >(
      `
      SELECT d.id,d.title,d.revision AS digest,t.pinned,t.checking_suspended AS suspended,t.expires_at AS expires
      FROM playground_worksheets t JOIN documents d ON d.id=t.document_id
      WHERE t.workspace_id=$1 AND (is_open OR expires_at>clock_timestamp())
      ORDER BY closed_at DESC NULLS FIRST,position`,
      [workspace],
    )
    const tabs: Board['tabs'] = [],
      trash: Board['trash'] = []
    for (const { expires, ...tab } of rows) {
      if (expires) trash.push({ ...tab, expires: expires.toISOString() })
      else tabs.push(tab)
    }
    const {
      rows: [setting],
    } = await db.query(
      "SELECT settings FROM preferences WHERE category='checking'",
    )
    const limit = setting?.settings.limit ?? 0
    if (!Number.isInteger(limit) || limit < 0 || limit > maxLimit)
      throw problem(409, 'Invalid checking limit.')
    const {
      rows: [history],
    } = await db.query(
      "SELECT settings FROM preferences WHERE category='history'",
    )
    return {
      backups: copies.info,
      historyKey: history?.settings.key,
      limit,
      tabs,
      trash,
      active: s.active,
      revision: s.revision,
      generation: s.generation,
      writer,
    }
  }
  async function access(input: Input<'access'>) {
    return transaction(
      async (db, s) => {
        let writer = false
        if (input.mode === 'release') {
          if (owns(s, input)) {
            await db.query(
              'UPDATE playground_state SET writer=NULL,lease_until=NULL WHERE workspace_id=$1',
              [workspace],
            )
          }
        } else if (
          input.mode === 'take' ||
          (input.mode === 'open' && (!s.live || s.writer === input.client))
        ) {
          if (input.mode === 'take' && input.generation !== s.generation)
            throw denied()
          const {
            rows: [row],
          } = await db.query(
            `UPDATE playground_state SET writer=$2,
          generation=generation+1,lease_until=${lifetime} WHERE workspace_id=$1 RETURNING generation`,
            [workspace, input.client],
          )
          s.generation = row.generation
          writer = true
          await db.query(
            `DELETE FROM documents d USING playground_worksheets t
          WHERE d.id=t.document_id AND t.workspace_id=$1 AND t.expires_at<=clock_timestamp()`,
            [workspace],
          )
        } else if (input.mode === 'renew' && owns(s, input)) {
          await db.query(
            `UPDATE playground_state SET lease_until=${lifetime} WHERE workspace_id=$1`,
            [workspace],
          )
          writer = true
        }
        const board = await snapshot(db, s, writer)
        if (input.mode === 'open' || input.mode === 'take')
          board.preferences = await readSettings(
            db,
            writer && input.mode === 'open' ? input.seed : undefined,
          )
        return board
      },
      (board) =>
        board.writer &&
        (input.mode === 'open' ||
          input.mode === 'take' ||
          (input.mode === 'renew' && copies.checkDate())),
    )
  }

  async function queryActive(id?: string, onlyDigest = false) {
    const {
      rows: [row],
    } = await pool
      .query<{ id: string; text: string; digest: string }>(
        `
      SELECT d.id,${onlyDigest ? "''" : 'd.source'} AS text,d.revision AS digest
      FROM playground_state s JOIN documents d ON d.workspace_id=s.workspace_id
      JOIN playground_worksheets t ON t.document_id=d.id AND t.is_open
      WHERE s.workspace_id=$1 AND d.id=coalesce($2::uuid,s.active_document_id)`,
        [workspace, id ?? null],
      )
      .catch(() => {
        throw unavailable()
      })
    if (!row) throw changed()
    return row
  }
  async function save({ id, auth, text, base, edited }: Input<'save'>) {
    if (!auth || !id) throw denied()
    if (!/^(0|[1-9]\d{0,18})$/.test(base) || !worksheet.safeParse(text).success)
      throw problem(400, 'Invalid document revision or Lean source.')
    return transaction(
      async (db, s) => {
        requireWriter(s, auth)
        const {
          rows: [row],
        } = await db.query<{ revision: string; same: boolean }>(
          `SELECT revision,source=$3 AS same FROM documents d
        JOIN playground_worksheets t ON t.document_id=d.id
        WHERE d.workspace_id=$1 AND d.id=$2 AND t.is_open FOR UPDATE OF d`,
          [workspace, id, text],
        )
        if (!row) throw changed()
        if (row.revision !== base) {
          if (row.same && row.revision === String(BigInt(base) + 1n))
            return row.revision
          throw problem(
            409,
            'Another client saved a different worksheet revision.',
          )
        }
        if (edited || !row.same)
          await db.query(
            'UPDATE playground_worksheets SET ever_edited=true WHERE document_id=$1 AND NOT ever_edited',
            [id],
          )
        if (row.same) return row.revision
        const {
          rows: [saved],
        } = await db.query(
          'UPDATE documents SET source=$2,revision=revision+1,updated_at=clock_timestamp() WHERE id=$1 RETURNING revision',
          [id, text],
        )
        return saved.revision as string
      },
      () => true,
    )
  }
  async function change({ auth, revision, action: a }: Input<'change'>) {
    return transaction(
      async (db, s) => {
        requireWriter(s, auth)
        if (s.revision !== revision) throw changed()
        const { tabs } = await snapshot(db, s, true)
        const order = tabs.map((t) => t.id)
        async function create(text: string, title?: string) {
          let n = 1
          while (tabs.some((t) => t.title === 'Worksheet ' + n)) n++
          const {
            rows: [d],
          } = await db.query(
            'INSERT INTO documents(workspace_id,title,source) VALUES($1,$2,$3) RETURNING id',
            [workspace, title ?? 'Worksheet ' + n, text],
          )
          await db.query(
            'INSERT INTO playground_worksheets(workspace_id,document_id,position,ever_edited) VALUES($1,$2,$3,$4)',
            [workspace, d.id, order.length, !!title],
          )
          s.active = d.id
        }
        if (a.type === 'emptyTrash') {
          await db.query(
            'DELETE FROM documents d USING playground_worksheets t WHERE d.id=t.document_id AND t.workspace_id=$1 AND NOT t.is_open',
            [workspace],
          )
        } else if (a.type === 'deleteTrashed') {
          const { rowCount } = await db.query(
            `DELETE FROM documents d USING playground_worksheets t
             WHERE d.id=t.document_id AND t.workspace_id=$1 AND t.document_id=$2
               AND NOT t.is_open AND t.expires_at>clock_timestamp()`,
            [workspace, a.id],
          )
          if (!rowCount) throw changed()
        } else if (a.type === 'limit') {
          await db.query(
            `INSERT INTO preferences(category,settings) VALUES('checking',jsonb_build_object('limit',$1::integer))
          ON CONFLICT(category) DO UPDATE SET settings=preferences.settings||excluded.settings,version=preferences.version+1`,
            [a.limit],
          )
        } else if (a.type === 'new')
          await create(startingText((await readSettings(db)).value.editor))
        else if (a.type === 'restore') {
          const { rowCount } = await db.query(
            `UPDATE playground_worksheets SET closed_at=NULL,expires_at=NULL,position=$3
          WHERE workspace_id=$1 AND document_id=$2 AND expires_at>clock_timestamp()`,
            [workspace, a.id, order.length],
          )
          if (!rowCount) throw changed()
          s.active = a.id
        } else {
          const i = order.indexOf(a.id)
          if (i < 0) throw changed()
          const tab = tabs[i]
          switch (a.type) {
            case 'select':
              s.active = a.id
              break
            case 'duplicate':
              await create(
                a.text,
                Array.from(tab.title).slice(0, 56).join('') + ' copy',
              )
              break
            case 'rename':
              await db.query(
                'UPDATE documents SET title=$2,updated_at=clock_timestamp() WHERE id=$1',
                [a.id, a.title],
              )
              break
            case 'suspend':
              await db.query(
                'UPDATE playground_worksheets SET checking_suspended=$2 WHERE document_id=$1',
                [a.id, a.suspended],
              )
              break
            case 'pin':
              await db.query(
                'UPDATE playground_worksheets SET pinned=$2 WHERE document_id=$1',
                [a.id, a.pinned],
              )
              break
            case 'move':
              if (a.position >= tabs.length)
                throw problem(400, 'Invalid tab position.')
              order.splice(i, 1)
              order.splice(a.position, 0, a.id)
              break
            case 'close': {
              if (tab.pinned)
                throw problem(409, 'Unpin the worksheet before closing it.')
              if (tab.digest !== a.digest) throw changed()
              const { value: options } = await readSettings(db)
              await db.query(
                `DELETE FROM documents d USING playground_worksheets t
              WHERE d.id=$1 AND d.id=t.document_id AND NOT t.ever_edited`,
                [a.id],
              )
              await db.query(
                `UPDATE playground_worksheets SET closed_at=now(),expires_at=now()+$2::integer * interval '24 hours' WHERE document_id=$1`,
                [a.id, options.storage.days],
              )
              order.splice(i, 1)
              if (!order.length) await create(startingText(options.editor))
              else if (s.active === a.id)
                s.active = order[Math.min(i, order.length - 1)]
              break
            }
          }
          if (order.length && (a.type === 'move' || a.type === 'close')) {
            // Move out of the dense range before assigning final positions.
            await db.query(
              'UPDATE playground_worksheets SET position=position+$2 WHERE workspace_id=$1 AND is_open',
              [workspace, tabs.length],
            )
            await db.query(
              `UPDATE playground_worksheets t SET position=u.n-1
            FROM unnest($1::uuid[]) WITH ORDINALITY AS u(id,n) WHERE t.document_id=u.id`,
              [order],
            )
          }
        }
        const {
          rows: [row],
        } = await db.query(
          'UPDATE playground_state SET active_document_id=$2,revision=revision+1 WHERE workspace_id=$1 RETURNING revision',
          [workspace, s.active],
        )
        s.revision = row.revision
        return snapshot(db, s, true)
      },
      () => true,
    )
  }
  async function archive(input: Input<'archive'>): Promise<Output<'archive'>> {
    return transaction(async (db, s) => {
      requireWriter(s, input.auth)
      if (input.mode === 'backup')
        return { filename: await copies.protect(db, 'manual') }
      if (input.mode === 'export') {
        const snapshot = await capture(db, workspace)
        const content = snapshot.build().toString('base64')
        return {
          content,
          filename:
            'LeanDesk-' + new Date().toISOString().slice(0, 10) + '.zip',
        }
      }
      const bytes = Buffer.from(input.content, 'base64')
      if (bytes.toString('base64') !== input.content)
        throw problem(400, 'Invalid archive encoding.')
      const data = inspect(bytes)
      if (input.mode === 'preview') return { summary: data.summary }
      if (
        input.revision !== s.revision ||
        input.fingerprint !== data.summary.fingerprint
      )
        throw changed()
      const filename = await copies.protect(db, 'before-restore')
      try {
        await replace(db, workspace, data)
      } catch {
        throw problem(
          409,
          'Replacement failed. The Playground transaction was rolled back.',
        )
      }
      return { filename }
    })
  }
  return {
    archive,
    access,
    preferences: ({ auth, version, value }: Input<'preferences'>) =>
      transaction(
        async (db, s) => {
          requireWriter(s, auth)
          const parsed = savedSettings.safeParse({ version, value })
          if (!parsed.success)
            throw problem(400, 'Invalid application settings.')
          return writeSettings(db, parsed.data)
        },
        () => true,
        true,
      ),
    change,
    save,
    read: (id: string) => queryActive(id),
    load: () => queryActive(),
    digest: async () => (await queryActive(undefined, true)).digest,
    // A surviving tab can renew until the next open claims a new generation.
    // A late shutdown must never shorten a newer writer's lease.
    async expireLease(auth: Credentials) {
      await pool.query(
        `UPDATE playground_state SET lease_until=clock_timestamp()
         WHERE workspace_id=$1 AND writer=$2 AND generation=$3`,
        [workspace, auth.client, auth.generation],
      )
    },
    authorize: (auth: Credentials) =>
      transaction(async (_, s) => requireWriter(s, auth)),
  }
}
