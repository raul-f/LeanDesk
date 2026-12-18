import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { existsSync } from 'node:fs'
import {
  connectDatabase,
  openPostgres,
} from '../server/src/storage/postgres.ts'
import { openManaged, serve } from '../server/dist/index.mjs'
import { cluster } from './database-cluster.mjs'
import { connect } from './examples/harness.mjs'

test('isolated PostgreSQL Playground', async (t) => {
  const { config, stop, start } = await cluster(t)
  const pool = connectDatabase(config)
  const servers = new Set()
  t.after(async () => {
    for (const desk of servers) await desk.shutdown()
    await pool.end()
  })
  const scalar = async (sql) => (await pool.query(sql)).rows[0].value
  const open = async () => {
    const managed = await openManaged(config)
    const desk = serve(
      managed.store,
      managed.dir,
      managed.file,
      undefined,
      managed.close,
    )
    servers.add(desk)
    desk.server.listen(0, '127.0.0.1')
    await once(desk.server, 'listening')
    return {
      ...desk,
      ...(await connect(desk.server.address().port, {
        close: true,
        writer: true,
      })),
    }
  }
  let a, b
  await t.test('first use is atomic, concurrent and unprivileged', async () => {
    assert.equal(
      await scalar(
        'SELECT rolsuper OR rolcreatedb OR rolcreaterole AS value FROM pg_roles WHERE rolname = current_user',
      ),
      false,
    )
    await pool.query('CREATE TABLE preferences(broken int)')
    await assert.rejects(openPostgres(pool), /already exists/)
    assert.equal(await scalar("SELECT to_regclass('documents') AS value"), null)
    await pool.query('DROP TABLE preferences')
    ;[a, b] = await Promise.all([openPostgres(pool), openPostgres(pool)])
    assert.equal(a.id, b.id)
    assert.equal(
      await scalar('SELECT count(*)::int AS value FROM documents'),
      1,
    )
    const initial = await a.load()
    assert.match(initial.id, /^[0-9a-f-]{36}$/)
    assert.deepEqual(initial, { id: initial.id, text: '', digest: '0' })
  })
  if (!a || !b) return
  const client = crypto.randomUUID()
  const { generation, active: id } = await a.playground.access({
    mode: 'open',
    client,
  })
  const auth = { client, generation }
  const save = (store, base, text) =>
    store.playground.save({ id, base, text, auth })
  await t.test(
    'rejects a closed active tab and rolls back its transaction',
    async () => {
      await assert.rejects(
        pool.query(
          "UPDATE playground_worksheets SET closed_at=now(), expires_at=now()+interval '1 day'",
        ),
        /foreign key/,
      )
      assert.equal(
        await scalar('SELECT is_open AS value FROM playground_worksheets'),
        true,
      )
    },
  )
  await t.test(
    'concurrent edits, retry and stale base after undo',
    async () => {
      const result = await Promise.allSettled([
        save(a, '0', 'one'),
        save(b, '0', 'two'),
      ])
      assert.equal(result.filter((x) => x.status === 'fulfilled').length, 1)
      assert.equal(
        result.find((x) => x.status === 'rejected').reason.status,
        409,
      )
      const row = await a.load()
      assert.equal(await save(b, '0', row.text), '1')
      assert.equal(await save(a, '1', ''), '2')
      await assert.rejects(save(b, '0', 'stale'), { status: 409 })
      assert.equal(
        await scalar('SELECT ever_edited AS value FROM playground_worksheets'),
        true,
      )
    },
  )
  await t.test(
    'fails closed on a newer schema or incorrect checksum',
    async () => {
      await pool.query(
        "INSERT INTO schema_version(version,checksum) VALUES(3,'future')",
      )
      await assert.rejects(openPostgres(pool), /Unsupported/)
      await pool.query('DELETE FROM schema_version WHERE version=3')
      const checksum = await scalar(
        'SELECT checksum AS value FROM schema_version WHERE version=1',
      )
      await pool.query(
        "UPDATE schema_version SET checksum='broken' WHERE version=1",
      )
      await assert.rejects(openPostgres(pool), /checksum/)
      await pool.query(
        'UPDATE schema_version SET checksum=$1 WHERE version=1',
        [checksum],
      )
    },
  )
  const text = "-- ' λ\nexample (α : Type) (x : α) : x = x := by\n  rfl\n"
  await t.test(
    'production API saves, checks Lean and reopens without writing a worksheet file',
    async () => {
      const desk = await open()
      assert.equal(desk.opening.storage, 'postgres')
      assert.equal(desk.opening.workspace, a.id)
      const { digest } = await desk.post('save', {
        text,
        base: desk.opening.digest,
      })
      assert.equal(digest, '3')
      const { token } = await desk.post('sync', { text })
      assert.deepEqual((await desk.post('diagnostics', { token })).messages, [])
      assert.equal(existsSync(desk.file), false)
      await desk.shutdown()
      // Expired, so a new opener need not take over. A still-open tab
      // can also reconnect if it renews first.
      assert.equal(
        await scalar(
          'SELECT lease_until <= clock_timestamp() AS value FROM playground_state',
        ),
        true,
      )
      const stillOpen = await a.playground.access({
        mode: 'renew',
        ...desk.auth,
      })
      assert.equal(stillOpen.writer, true)
      const next = await open()
      await a.playground.expireLease(desk.auth)
      await assert.rejects(a.playground.authorize(desk.auth), { status: 409 })
      await a.playground.authorize(next.auth)
      assert.equal(next.opening.text, text)
      await next.post('save', { base: '2', text: 'old' }, 409)
      assert.equal((await next.post('load')).text, text)
      await next.shutdown()
    },
  )
  await t.test(
    'outage rejects saves and restart preserves the same document',
    async () => {
      stop()
      // The synchronous CLI call blocked the event loop while the server
      // closed its sockets. Wait for idle connection removal before reconnecting.
      for (let n = 0; pool.totalCount && n < 100; n++)
        await new Promise((r) => setTimeout(r, 20))
      assert.equal(pool.totalCount, 0)
      await assert.rejects(save(a, '3', 'offline'), { status: 503 })
      start()
      assert.equal((await openPostgres(pool)).id, a.id)
      assert.deepEqual(await a.load(), { id, text, digest: '3' })
    },
  )
})

test('database stops before LeanDesk with an unexpired writer', async (t) => {
  let first, next
  t.after(async () => {
    await first?.close()
    await next?.close()
  })
  const db = await cluster(t)
  first = await openManaged(db.config)
  const client = crypto.randomUUID()
  const { active: id, generation } = await first.store.playground.access({
    mode: 'open',
    client,
  })
  const previous = { client, generation }
  await first.store.playground.save({
    id,
    auth: previous,
    base: '0',
    text: '-- persisted',
  })

  // Simulate container recreation without a chance to expire the lease.
  db.stop()
  await first.close()
  first = undefined
  db.start()
  next = await openManaged(db.config)
  const desk = next.store.playground
  const [a, b] = await Promise.all(
    [crypto.randomUUID(), crypto.randomUUID()].map(async (client) => ({
      client,
      ...(await desk.access({ mode: 'open', client })),
    })),
  )
  assert.notEqual(a.writer, b.writer, 'Exactly one opener should be editable')
  const winner = a.writer ? a : b
  const auth = { client: winner.client, generation: winner.generation }
  assert.equal(BigInt(auth.generation), BigInt(generation) + 1n)
  assert.equal(
    (await desk.access({ mode: 'renew', ...previous })).writer,
    false,
  )
  await assert.rejects(
    desk.save({ id, auth: previous, base: '1', text: '-- stale' }),
    { status: 409 },
  )
  assert.equal((await desk.read(id)).text, '-- persisted')
  assert.equal((await desk.access({ mode: 'renew', ...auth })).writer, true)

  // Opening another connection to the same running database preserves the lease.
  const other = await openManaged(db.config)
  try {
    assert.equal(
      (
        await other.store.playground.access({
          mode: 'open',
          client: crypto.randomUUID(),
        })
      ).writer,
      false,
    )
    await desk.authorize(auth)
    assert.equal(
      await desk.save({ id, auth, base: '1', text: '-- current' }),
      '2',
    )
  } finally {
    await other.close()
  }
})

test('managed tabs and ownership', async (t) => {
  const { config } = await cluster(t)
  const pool = connectDatabase(config)
  t.after(() => pool.end())
  // Recreate an Alpha 2 installation using the unmodified first migration.
  const { readFileSync } = await import('node:fs')
  const { createHash } = await import('node:crypto')
  const sql = readFileSync(
    'server/migrations/001_playground.sql',
    'utf8',
  ).replace(/\r\n/g, '\n')
  await pool.query(sql)
  await pool.query(
    'CREATE TABLE schema_version(version integer primary key,checksum text,applied_at timestamptz default now())',
  )
  await pool.query(
    'INSERT INTO schema_version(version,checksum) VALUES(1,$1)',
    [createHash('sha256').update(sql).digest('hex')],
  )
  const {
    rows: [{ id }],
  } = await pool.query(
    "UPDATE documents SET source='-- original', revision=7 RETURNING id",
  )
  await pool.query('UPDATE playground_worksheets SET ever_edited=true')
  const desk = (await openPostgres(pool)).playground
  const client = crypto.randomUUID(),
    other = crypto.randomUUID()
  let board = await desk.access({ mode: 'open', client })
  let auth = { client, generation: board.generation }
  const change = async (action) =>
    (board = await desk.change({ auth, revision: board.revision, action }))
  const save = (id, base, text) => desk.save({ id, base, text, auth })
  const stale = { status: 409 }
  await t.test(
    'upgrade keeps the active UUID, contents and revision',
    async () => {
      assert.equal(board.active, id)
      assert.deepEqual(await desk.load(), {
        id,
        text: '-- original',
        digest: '7',
      })
      assert.equal(
        (await desk.access({ mode: 'open', client: other })).writer,
        false,
      )
      await assert.rejects(
        desk.save({ id, base: '7', text: 'no lease' }),
        stale,
      )
    },
  )
  await t.test(
    'equal titles and equal sources remain independent, late save goes to inactive tab',
    async () => {
      await change({ type: 'duplicate', id, text: '-- original' })
      const copy = board.active
      assert.notEqual(copy, id)
      await change({ type: 'rename', id: copy, title: 'Worksheet 1' })
      await change({ type: 'pin', id: copy, pinned: true })
      await change({ type: 'move', id: copy, position: 0 })
      await assert.rejects(
        change({ type: 'close', id: copy, digest: '0' }),
        stale,
      )
      await assert.rejects(
        desk.change({ auth, revision: '0', action: { type: 'new' } }),
        stale,
      )
      await save(id, '7', '-- late')
      assert.equal((await desk.read(copy)).text, '-- original')
      const reopened = (await openPostgres(pool)).playground
      assert.equal((await reopened.load()).id, copy)
      assert.deepEqual(
        (await reopened.access({ mode: 'renew', ...auth })).tabs.map((x) => [
          x.id,
          x.title,
          x.pinned,
        ]),
        [
          [copy, 'Worksheet 1', true],
          [id, 'Worksheet 1', false],
        ],
      )
      await assert.rejects(change({ type: 'close', id, digest: '7' }), stale)
    },
  )
  await t.test(
    'takeover fences the old writer even at a matching revision',
    async () => {
      const previous = auth
      const takeover = {
        mode: 'take',
        generation: auth.generation,
        client: other,
      }
      const next = await desk.access(takeover)
      assert.equal(next.writer, true)
      await assert.rejects(save(id, '8', '-- stale'), stale)
      await assert.rejects(change({ type: 'new' }), stale)
      await assert.rejects(desk.authorize(auth), stale)
      await assert.rejects(desk.access(takeover), stale)
      assert.equal(
        (await desk.access({ mode: 'renew', ...previous })).writer,
        false,
      )
      await desk.access({ mode: 'release', ...previous })
      auth = { client: other, generation: next.generation }
      await desk.authorize(auth)
      await pool.query(
        "UPDATE playground_state SET lease_until=now()-interval '1 second'",
      )
      await assert.rejects(save(id, '8', 'expired'), { status: 423 })
      const again = await desk.access({ mode: 'open', client })
      assert.equal(again.writer, true)
      await assert.rejects(save(id, '8', 'stale'), stale)
      auth = { client, generation: again.generation }
    },
  )
  await t.test(
    'close, restore, expiry, erased work and atomic last-tab replacement',
    async () => {
      const copy = board.active
      await change({ type: 'pin', id: copy, pinned: false })
      await change({ type: 'close', id: copy, digest: '0' })
      await assert.rejects(save(copy, '0', 'closed'), stale)
      assert.equal(board.active, id)
      await change({ type: 'close', id, digest: '8' })
      const blank = board.active
      assert.equal(board.tabs.length, 1)
      assert.equal(board.trash.length, 2)
      assert.equal((await desk.load()).text, '')
      await change({ type: 'restore', id })
      assert.equal((await desk.load()).text, '-- late')
      await change({ type: 'close', id: blank, digest: '0' })
      assert.equal(board.trash.length, 1)
      await change({ type: 'new' })
      const erased = board.active
      await desk.save({ id: erased, base: '0', text: '', edited: true, auth })
      await change({ type: 'close', id: erased, digest: '0' })
      assert.equal(board.trash[0].id, erased)
      await pool.query(
        "UPDATE playground_worksheets SET closed_at=now()-interval '8 days',expires_at=now()-interval '1 day' WHERE document_id=$1",
        [copy],
      )
      await assert.rejects(change({ type: 'restore', id: copy }), stale)
      await desk.access({ mode: 'release', ...auth })
      assert.equal(
        (await desk.access({ mode: 'open', client: other })).writer,
        true,
      )
      assert.equal(
        (await pool.query('SELECT 1 FROM documents WHERE id=$1', [copy]))
          .rowCount,
        0,
      )
    },
  )
})

test('versioned application settings, preambles and per-closure retention', async (t) => {
  let pool
  t.after(() => pool?.end())
  const { config } = await cluster(t)
  pool = connectDatabase(config)
  const desk = (await openPostgres(pool)).playground
  const client = crypto.randomUUID(),
    reader = crypto.randomUUID()
  const { defaults } = await import('../shared/src/settings.ts')
  const seed = { ...defaults.appearance, palette: 'Azure', format: 'Plain' }
  let board = await desk.access({ mode: 'open', client, seed })
  const auth = { client, generation: board.generation }
  assert.deepEqual(board.preferences, {
    version: 1,
    value: { ...defaults, appearance: seed },
  })
  const other = await desk.access({
    mode: 'open',
    client: reader,
    seed: defaults.appearance,
  })
  assert.deepEqual(other.preferences, board.preferences)
  assert.equal(other.writer, false)
  const custom = 'import Std\n\n-- ∀ α\n'
  const value = {
    ...defaults,
    editor: { ...defaults.editor, starter: 'Custom', custom },
    storage: { days: 3 },
  }
  const write = { auth, version: 1, value }
  const stale = { status: 409 }
  await assert.rejects(
    desk.preferences({ ...write, auth: { ...auth, client: reader } }),
    stale,
  )
  await assert.rejects(
    desk.preferences({ ...write, value: { ...value, storage: { days: 0 } } }),
    { status: 400 },
  )
  const saved = await desk.preferences(write)
  assert.equal(saved.version, 2)
  assert.deepEqual(await desk.preferences(write), saved)
  await assert.rejects(desk.preferences({ ...write, value: defaults }), stale)
  assert.equal((await desk.load()).text, '')
  const change = async (action) =>
    (board = await desk.change({ action, revision: board.revision, auth }))
  const close = () =>
    change({
      type: 'close',
      id: board.active,
      digest: board.tabs.find((x) => x.id === board.active).digest,
    })
  await close()
  assert.equal((await desk.load()).text, custom)
  const untouched = board.active
  await change({ type: 'new' })
  assert.equal((await desk.load()).text, custom)
  await close()
  assert.equal(board.active, untouched)
  assert.equal(board.trash.length, 0)
  await change({ type: 'duplicate', id: untouched, text: '-- copy' })
  assert.equal((await desk.load()).text, '-- copy')
  await close()
  assert.equal(board.trash.length, 1)
  const first = board.trash[0]
  const duration = async (id) =>
    Number(
      (
        await pool.query(
          'SELECT extract(epoch from expires_at-closed_at) AS seconds FROM playground_worksheets WHERE document_id=$1',
          [id],
        )
      ).rows[0].seconds,
    )
  assert.equal(await duration(first.id), 3 * 86400)
  const next = {
    ...value,
    editor: { ...value.editor, starter: 'Mathlib' },
    storage: { days: 90 },
  }
  await desk.preferences({ auth, version: 2, value: next })
  assert.equal((await desk.load()).text, custom)
  await desk.save({ auth, id: untouched, text: '', base: '0', edited: true })
  await change({ type: 'close', id: untouched, digest: '1' })
  assert.equal((await desk.load()).text, 'import Mathlib\n\n')
  assert.equal(await duration(untouched), 90 * 86400)
  assert.deepEqual(
    board.trash.find((t) => t.id === first.id),
    first,
  )
  await change({ type: 'restore', id: untouched })
  assert.equal((await desk.load()).text, '')
  const reopened = (await openPostgres(pool)).playground
  const taken = await reopened.access({
    mode: 'take',
    client: reader,
    generation: auth.generation,
  })
  assert.deepEqual(taken.preferences, { version: 3, value: next })
  await assert.rejects(
    desk.preferences({ auth, version: 3, value: defaults }),
    stale,
  )
})
