import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { once } from 'node:events'
import { chromium, expect } from '@playwright/test'
import { openManaged, serve } from '../server/dist/index.mjs'
import { cluster } from './database-cluster.mjs'
import { connect } from './examples/harness.mjs'

test('managed browser sessions', async (t) => {
  const db = await cluster(t)
  const browser = await chromium.launch({
    executablePath: process.env.LEANDESK_CHROMIUM,
  })
  t.after(() => browser.close())
  const example = 'example (n : Nat) : n = n := by\n  rfl'
  async function launch(t, config) {
    const managed = await openManaged(config)
    const desk = serve(
      managed.store,
      managed.dir,
      managed.file,
      undefined,
      managed.close,
    )
    desk.server.listen(0, '127.0.0.1')
    await once(desk.server, 'listening')
    const port = desk.server.address().port
    const context = await browser.newContext()
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('dialog', (d) => d.accept())
    t.after(async () => {
      await context.close()
      await desk.shutdown()
      assert.deepEqual(errors, [])
    })
    const url = 'http://127.0.0.1:' + port + '/'
    await page.goto(url)
    const editor = page.getByRole('textbox', { name: 'Lean worksheet' })
    const edit = async (source) => {
      await editor.focus()
      await page.keyboard.press('Control+a')
      await page.keyboard.insertText(source)
      await page.keyboard.press('Control+s')
    }
    return { page, url, edit, port }
  }
  await t.test(
    'PostgreSQL saves, per-tab history, refresh and offline recovery',
    async (t) => {
      const { page, edit, port } = await launch(t, db.config)
      await expect(page.getByText('PostgreSQL · Playground')).toBeVisible()
      const { post, opening } = await connect(port)
      assert.equal(opening.text, '')
      const confirmed = async (text) =>
        expect
          .poll(async () => (await post('load')).text, { timeout: 15000 })
          .toBe(text)
      await edit(example)
      await confirmed(example)
      await edit('-- second\n' + example)
      await confirmed('-- second\n' + example)
      await expect(page.getByText('Saved', { exact: true })).toBeVisible()
      await page.reload()
      await page.getByRole('button', { name: 'History' }).click()
      await expect(page.getByLabel('Revision preview')).toHaveValue(example)
      await page.getByRole('button', { name: 'Close history' }).click()
      db.stop()
      await edit('-- offline\n' + example)
      await expect(page.getByText(/Retrying save/)).toBeVisible({
        timeout: 12000,
      })
      await expect(page.getByText('Saved', { exact: true })).toHaveCount(0)
      await expect(page.getByText('0 errors · 0 warnings')).toBeVisible()
      db.start()
      await confirmed('-- offline\n' + example)
      await expect(page.getByText('Saved', { exact: true })).toBeVisible()
      const second = await page.context().newPage()
      await second.goto(page.url())
      await second.getByRole('button', { name: 'History' }).click()
      await expect(second.getByText(/Earlier copies will appear/)).toBeVisible()
    },
  )
  await t.test(
    'temporary editing has working Lean and never claims a save',
    async (t) => {
      const { page, edit } = await launch(t, null)
      await expect(page.getByText('Temporary', { exact: true })).toBeVisible()
      await edit(example)
      await expect(page.getByText('No goals at this position')).toBeVisible()
      await expect(page.getByText('Saved', { exact: true })).toHaveCount(0)
      await page.reload()
      await expect(page.getByLabel('Revision preview')).toHaveValue(example)
    },
  )
})
