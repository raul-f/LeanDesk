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
      await expect(page.getByText('No errors or warnings')).toBeVisible()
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
  const button = (page, name) => page.getByRole('button', { name, exact: true })
  const editor = (page) => page.getByRole('textbox', { name: 'Lean worksheet' })
  const menu = async (page, name) => {
    await button(page, 'Worksheet actions').click()
    await page
      .getByRole('dialog')
      .getByRole('button', { name: new RegExp('^' + name) })
      .click()
  }
  const selected = async (page, name) =>
    expect(button(page, name)).toHaveAttribute('aria-pressed', 'true')
  await t.test(
    'suspension survives editing, switching and refresh while the loaded limit protects undo',
    async (t) => {
      const { config } = await cluster(t)
      const { page, edit, port } = await launch(t, config)
      await selected(page, 'Worksheet 1')
      const { post, opening } = await connect(port)
      const loaded = async () => (await post('status')).loaded
      const checked = async (value) =>
        expect(page.locator('.messages')).toContainText(value, {
          timeout: 15000,
        })
      await expect(
        page.getByRole('combobox', { name: 'Lean environment' }),
      ).toHaveCount(0)
      await edit('#eval 17')
      await checked('17')
      await menu(page, 'Suspend checking')
      await expect(
        page.getByText('Checking suspended', { exact: true }),
      ).toBeVisible()
      await expect(button(page, 'Restart Lean')).toBeDisabled()
      await edit('#eval 29')
      await expect.poll(async () => (await post('load')).text).toBe('#eval 29')
      assert.deepEqual(await loaded(), [])
      await page.reload()
      await expect(
        page.getByText('Checking suspended', { exact: true }),
      ).toBeVisible()
      await button(page, 'New worksheet').click()
      await selected(page, 'Worksheet 2')
      await edit('#eval 31')
      await checked('31')
      const id = (await post('load')).id
      await button(page, 'Worksheet 1').click()
      await expect(
        page.getByText('Checking suspended', { exact: true }),
      ).toBeVisible()
      await expect(page.locator('.messages')).not.toContainText('31')
      await menu(page, 'Resume checking')
      await checked('29')
      assert.deepEqual(await loaded(), [id, opening.id])
      await button(page, 'Worksheet actions').click()
      await page.getByText('Lean memory', { exact: true }).click()
      await page.getByLabel('Loaded worksheet limit').selectOption('1')
      await expect.poll(loaded).toEqual([opening.id])
      await button(page, 'Worksheet 2').click()
      await checked('31')
      assert.deepEqual(await loaded(), [id])
      await editor(page).focus()
      await page.keyboard.press('Control+z')
      await expect(page.locator('#code .view-lines')).not.toContainText('31')
      await page.keyboard.press('Control+y')
      await checked('31')
      await button(page, 'Restart Lean').click()
      await checked('31')
      await page.reload()
      await button(page, 'Worksheet actions').click()
      await page.getByText('Lean memory', { exact: true }).click()
      await expect(page.getByLabel('Loaded worksheet limit')).toHaveValue('1')
    },
  )
  await t.test(
    'Folio background close preserves selection and undo, Trash restores the correct worksheet',
    async (t) => {
      const { config } = await cluster(t)
      const { page, edit } = await launch(t, config)
      await selected(page, 'Worksheet 1')
      await edit('-- keep me')
      await expect(page.getByText('Saved', { exact: true })).toBeVisible()
      await button(page, 'New worksheet').click()
      await selected(page, 'Worksheet 2')
      await edit('-- active')
      await expect(page.getByText('Saved', { exact: true })).toBeVisible()
      await button(page, 'Focus mode').click()
      await button(page, 'Close Worksheet 1').click()
      await expect(button(page, 'Worksheet 1')).toHaveCount(0)
      await selected(page, 'Worksheet 2')
      await expect(page.locator('#code .view-lines')).toContainText('active')
      await editor(page).focus()
      await page.keyboard.press('Control+z')
      await expect(page.locator('#code .view-lines')).not.toContainText(
        'active',
      )
      await page.keyboard.press('Control+y')
      await button(page, 'Settings').click()
      await page.keyboard.press('Alt+n')
      await button(page, 'Trash').click()
      await page
        .getByRole('dialog')
        .getByRole('button', { name: /Worksheet 1/ })
        .click()
      await selected(page, 'Worksheet 1')
      await expect(page.locator('#code .view-lines')).toContainText('keep me')
      await expect(
        page
          .getByRole('group', { name: 'Worksheets' })
          .locator('button[aria-pressed]'),
      ).toHaveCount(2)
      await page.reload()
      await expect(button(page, 'Focus mode')).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      await page.setViewportSize({ width: 390, height: 844 })
      await button(page, 'Worksheet actions').click()
      await page.keyboard.press('Escape')
      await expect(button(page, 'Focus mode')).toHaveAttribute(
        'aria-pressed',
        'true',
      )
      await page.keyboard.press('Escape')
      await expect(button(page, 'Focus mode')).toHaveAttribute(
        'aria-pressed',
        'false',
      )
    },
  )
  await t.test('reopen shortcuts after and during a close', async (t) => {
    const { config } = await cluster(t)
    const { page, port, edit } = await launch(t, config)
    const { post } = await connect(port)
    await button(page, 'New worksheet').click()
    await selected(page, 'Worksheet 2')
    await edit('-- distinct')
    await expect(page.getByText('Saved', { exact: true })).toBeVisible()
    const original = await post('load')
    const restored = async () => {
      await selected(page, 'Worksheet 2')
      await expect(page.locator('#code .view-lines')).toContainText('distinct')
      assert.equal((await post('load')).id, original.id)
    }
    for (const key of ['Alt+r', 'Alt+u']) {
      await page.keyboard.press('Alt+w')
      await selected(page, 'Worksheet 1')
      await editor(page).focus()
      await page.keyboard.press(key)
      await restored()
    }

    // Hold the close until the shortcut has reached the page.
    const quickReopen = async (key, reject = false) => {
      const release = Promise.withResolvers()
      const closing = page.waitForRequest('**/api/change')
      await page.route(
        '**/api/change',
        async (route) => {
          await release.promise
          if (reject)
            await route.fulfill({
              status: 409,
              json: { error: 'Close denied' },
            })
          else await route.continue()
        },
        { times: 1 },
      )
      await button(page, 'Close worksheet').click()
      await closing
      try {
        await page.keyboard.press(key)
      } finally {
        release.resolve()
      }
      await expect(button(page, 'Worksheet actions')).toBeEnabled()
    }
    await quickReopen('Alt+r')
    await restored()

    // A failed or discarded close must never restore the older Worksheet 2.
    await button(page, 'Close worksheet').click()
    await selected(page, 'Worksheet 1')
    await quickReopen('Alt+u', true)
    await expect(page.getByText('Close denied')).toBeVisible()
    await selected(page, 'Worksheet 1')
    await button(page, 'New worksheet').click()
    await selected(page, 'Worksheet 2')
    await quickReopen('Alt+u')
    await selected(page, 'Worksheet 1')
    await expect(
      page
        .getByRole('group', { name: 'Worksheets' })
        .locator('button[aria-pressed]'),
    ).toHaveCount(1)
    await page.keyboard.press('Alt+u')
    await restored()
  })
  await t.test(
    'switch with delayed save, independent undo, pin, rename, order, refresh and restore',
    async (t) => {
      const { config } = await cluster(t)
      const { page, port, edit } = await launch(t, config)
      await selected(page, 'Worksheet 1')
      const { post, opening } = await connect(port)
      await edit('-- seed')
      await expect(page.getByText('Saved', { exact: true })).toBeVisible()
      await menu(page, 'Duplicate')
      await selected(page, 'Worksheet 1 copy')
      await menu(page, 'Rename')
      await page.getByLabel('Worksheet title').fill('Linear maps')
      await button(page, 'Rename').click()
      await selected(page, 'Linear maps')
      await menu(page, 'Pin')
      await expect(button(page, 'Close worksheet')).toHaveCount(0)
      await menu(page, 'Move left')
      await expect(
        page
          .getByRole('group', { name: 'Worksheets' })
          .getByRole('button')
          .first(),
      ).toHaveAccessibleName('Linear maps')
      const held = { seen: false },
        allow = Promise.withResolvers()
      await page.route(
        '**/api/save',
        async (route) => {
          held.seen = true
          await allow.promise
          await route.continue()
        },
        { times: 1 },
      )
      await editor(page).focus()
      await page.keyboard.press('Control+a')
      await page.keyboard.insertText('independent')
      await button(page, 'Worksheet 1').click()
      await selected(page, 'Worksheet 1')
      await expect.poll(() => held.seen).toBe(true)
      await expect(page.locator('#code .view-lines')).toContainText('seed')
      await edit('-- original')
      await expect(page.getByText('Saved', { exact: true })).toBeVisible()
      allow.resolve()
      await expect
        .poll(async () => (await post('read', { id: opening.id })).text)
        .toBe('-- original')
      await expect(page.locator('[aria-label="Unsaved"]')).toHaveCount(0)
      await button(page, 'Linear maps').click()
      await selected(page, 'Linear maps')
      await expect(page.locator('#code .view-lines')).toContainText(
        'independent',
      )
      await page.keyboard.press('Control+z')
      await expect(page.locator('#code .view-lines')).toContainText('seed')
      await page.keyboard.press('Control+y')
      await expect(page.locator('#code .view-lines')).toContainText(
        'independent',
      )
      await page.keyboard.press('Control+s')
      await expect(page.getByText('Saved', { exact: true })).toBeVisible()
      await page.reload()
      await selected(page, 'Linear maps')
      await expect(button(page, 'Close worksheet')).toHaveCount(0)
      await expect(page.locator('#code .view-lines')).toContainText(
        'independent',
      )
      await menu(page, 'Unpin')
      await button(page, 'Close worksheet').click()
      await selected(page, 'Worksheet 1')
      await expect(page.locator('#code .view-lines')).toContainText('original')
      await menu(page, 'Reopen closed')
      await selected(page, 'Linear maps')
      await expect(page.locator('#code .view-lines')).toContainText(
        'independent',
      )
      await button(page, 'New worksheet').click()
      await selected(page, 'Worksheet 2')
      await button(page, 'Close worksheet').click()
      await selected(page, 'Linear maps')
      // An unsaved copy can outlive its tab on a different device.
      await page.evaluate((workspace) => {
        localStorage.setItem(
          'desk.draft.' +
            workspace +
            '.' +
            crypto.randomUUID() +
            '.' +
            crypto.randomUUID(),
          JSON.stringify({ text: '-- stranded', base: '0', time: Date.now() }),
        )
      }, opening.workspace)
      await menu(page, 'Trash')
      const download = page.waitForEvent('download')
      await page
        .getByRole('button', { name: /Download Closed worksheet/ })
        .click()
      assert.equal(
        (await download).suggestedFilename(),
        'Closed worksheet.lean',
      )
    },
  )
  await t.test(
    'reader cannot edit or control Lean, takeover fences delayed save and preserves recovery',
    async (t) => {
      const { config } = await cluster(t)
      const { page, port, edit, url } = await launch(t, config)
      const { post, opening } = await connect(port)
      await edit('-- saved')
      await expect(page.getByText('Saved', { exact: true })).toBeVisible()
      const second = await browser.newPage()
      t.after(() => second.close())
      await second.goto(url)
      await expect(button(second, 'Take over')).toBeVisible()
      await expect(button(second, 'Restart Lean')).toBeDisabled()
      await expect(button(second, 'New worksheet')).toHaveCount(0)
      await editor(second).focus()
      await second.keyboard.insertText('not allowed')
      await expect(second.locator('#code .view-lines')).not.toContainText(
        'allowed',
      )
      await post('restart', {}, 409)
      await post('sync', { text: '-- denied' }, 409)
      await post('save', { base: '1', id: opening.id, text: '-- denied' }, 409)
      const held = { seen: false },
        allow = Promise.withResolvers()
      await page.route(
        '**/api/save',
        async (route) => {
          held.seen = true
          await allow.promise
          await route.continue()
        },
        { times: 1 },
      )
      await edit('-- draft')
      await expect.poll(() => held.seen).toBe(true)
      await button(second, 'Take over').click()
      await button(second, 'Take over editing').click()
      await expect(button(second, 'New worksheet')).toBeVisible()
      const rejected = page.waitForResponse((r) =>
        r.url().endsWith('/api/save'),
      )
      allow.resolve()
      assert.equal((await rejected).status(), 409)
      await expect(button(page, 'Take over')).toBeVisible({ timeout: 10000 })
      await expect(page.locator('#code .view-lines')).toContainText('draft')
      await editor(second).focus()
      await second.keyboard.press('Control+a')
      await second.keyboard.insertText('-- newer')
      await second.keyboard.press('Control+s')
      await expect(second.getByText('Saved', { exact: true })).toBeVisible()
      assert.equal((await post('load')).text, '-- newer')
      await button(page, 'Take over').click()
      await button(page, 'Take over editing').click()
      await expect(page.getByLabel('Revision preview')).toHaveValue('-- draft')
      assert.equal((await post('load')).text, '-- newer')
    },
  )
})
