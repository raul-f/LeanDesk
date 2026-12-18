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
      ...(await connect(desk.server.address().port, { close: true })),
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
    assert.deepEqual(await a.load(), { text: '', digest: '0' })
  })
  if (!a || !b) return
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
        a.save('0', 'one'),
        b.save('0', 'two'),
      ])
      assert.equal(result.filter((x) => x.status === 'fulfilled').length, 1)
      assert.equal(
        result.find((x) => x.status === 'rejected').reason.status,
        409,
      )
      const row = await a.load()
      assert.equal(await b.save('0', row.text), '1')
      assert.equal(await a.save('1', ''), '2')
      await assert.rejects(b.save('0', 'stale'), { status: 409 })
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
        "INSERT INTO schema_version(version,checksum) VALUES(2,'future')",
      )
      await assert.rejects(openPostgres(pool), /Unsupported/)
      await pool.query('DELETE FROM schema_version WHERE version=2')
      const checksum = await scalar(
        'SELECT checksum AS value FROM schema_version',
      )
      await pool.query("UPDATE schema_version SET checksum='broken'")
      await assert.rejects(openPostgres(pool), /checksum/)
      await pool.query('UPDATE schema_version SET checksum=$1', [checksum])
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
      const next = await open()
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
      await assert.rejects(a.save('3', 'offline'), { status: 503 })
      start()
      assert.equal((await openPostgres(pool)).id, a.id)
      assert.deepEqual(await a.load(), { text, digest: '3' })
    },
  )
})
