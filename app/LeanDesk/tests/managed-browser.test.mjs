import { test } from 'node:test'
import { strict as assert } from 'node:assert'
import { once } from 'node:events'
import { chromium, expect } from '@playwright/test'
import { openManaged, serve } from '../server/dist/index.mjs'
import { cluster } from './database-cluster.mjs'
import { connect } from './examples/harness.mjs'
import { savedTextProbe } from './production.mjs'

test('managed browser sessions', async (t) => {
  const db = await cluster(t)
  const browser = await chromium.launch({
    executablePath: process.env.LEANDESK_CHROMIUM,
  })
  t.after(() => browser.close())
  const example = 'example (n : Nat) : n = n := by\n  rfl'
  async function launch(t, config, options = {}, prepare) {
    const context = await browser.newContext(options)
    let desk
    const errors = []
    // Stop the app before tearing down its isolated database.
    t.after(async () => {
      await context.close()
      await desk?.shutdown()
      assert.deepEqual(errors, [])
    })
    if (config === undefined) config = (await cluster(t)).config
    async function start(port) {
      const managed = await openManaged(config)
      desk = serve(
        managed.store,
        managed.dir,
        managed.file,
        undefined,
        managed.close,
      )
      desk.server.listen(port, '127.0.0.1')
      await once(desk.server, 'listening')
    }
    await start(0)
    const port = desk.server.address().port
    await prepare?.(context)
    const page = await context.newPage()
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('dialog', (d) => d.accept())
    const url = 'http://127.0.0.1:' + port + '/'
    await page.goto(url)
    const editor = page.getByRole('textbox', { name: 'Lean worksheet' })
    const edit = async (source) => {
      await editor.focus()
      await page.keyboard.press('Control+a')
      await page.keyboard.insertText(source)
      await page.keyboard.press('Control+s')
    }
    async function restart() {
      await desk.shutdown()
      // No pagehide release can reach the old server in this order.
      await page.goto('about:blank')
      await start(port)
      await page.goto(url)
    }
    return { page, url, edit, port, restart, server: desk.server }
  }
  await t.test(
    'PostgreSQL saves, per-tab history, refresh and offline recovery',
    async (t) => {
      const { page, edit, port } = await launch(t, db.config)
      await expect(page.getByText('PostgreSQL · Playground')).toBeVisible()
      const { opening } = await connect(port, { close: true })
      assert.equal(opening.text, '')
      const confirmed = (text) =>
        expect.poll(() => savedTextProbe(port), { timeout: 15000 }).toBe(text)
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
      await page.getByRole('button', { name: 'Settings', exact: true }).click()
      await page.reload()
      await expect(
        page.getByRole('heading', { name: 'Appearance' }),
      ).toBeVisible()
      await page
        .getByRole('button', { name: 'Playground', exact: true })
        .click()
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
  const draftTexts = (page) =>
    page.evaluate(() =>
      Object.keys(localStorage)
        .filter((key) => key.startsWith('desk.draft.'))
        .map((key) => JSON.parse(localStorage[key]).text),
    )
  await t.test(
    'rejected save stays downloadable and resumes after correction',
    async (t) => {
      const { page, edit, port } = await launch(t)
      await selected(page, 'Worksheet 1')
      const { post } = await connect(port)
      let writes = 0
      await page.route('**/api/save', (route) => {
        writes++
        if (route.request().postDataJSON().text === '-- invalid')
          return route.fulfill({
            status: 400,
            json: { error: 'Invalid source' },
          })
        return route.continue()
      })
      await edit('-- invalid')
      await expect(page.getByText(/Invalid source/).first()).toBeVisible()
      await expect(button(page, 'Download')).toBeEnabled()
      await editor(page).focus()
      await page.keyboard.press('Control+s')
      assert.equal((await post('load')).text, '')
      assert.deepEqual(await draftTexts(page), ['-- invalid'])
      await page.keyboard.press('Control+a')
      await page.keyboard.insertText('-- corrected')
      await expect
        .poll(async () => (await post('load')).text)
        .toBe('-- corrected')
      assert.equal(writes, 2)
      await expect.poll(() => draftTexts(page)).toEqual([])
    },
  )

  await t.test(
    'uncommitted close cannot arrive after editing resumes',
    async (t) => {
      const { page, port, edit } = await launch(t)
      await selected(page, 'Worksheet 1')
      const { post, opening } = await connect(port)
      // Keep routing installed across the renewal. Interrupt only the close.
      let request
      await page.route('**/api/change', (route) => {
        if (request) return route.continue()
        request = route.request().postDataJSON()
        return route.abort('failed')
      })
      await button(page, 'Close worksheet').click()
      // Allow one 6.5 s request timeout and the next 2.2 s heartbeat.
      await expect(page.getByText(/change was not applied/)).toBeVisible({
        timeout: 15000,
      })
      await expect(button(page, 'Close worksheet')).toBeEnabled()
      assert.equal(request.action.type, 'close')
      await post('change', request, 409)
      assert.equal((await post('load')).id, opening.id)
      await edit('-- safe')
      await expect.poll(async () => (await post('load')).text).toBe('-- safe')
    },
  )

  await t.test(
    'lost PostgreSQL save reply with a newer manual edit',
    async (t) => {
      const { page, port, edit } = await launch(t)
      await selected(page, 'Worksheet 1')
      const { post, opening } = await connect(port)
      const release = Promise.withResolvers()
      const attempts = []
      await page.route('**/api/save', async (route) => {
        const { text, base, kind } = route.request().postDataJSON()
        attempts.push({ text, base, kind })
        if (attempts.length > 1) return route.continue()
        const response = await route.fetch()
        assert.equal(response.status(), 200)
        await release.promise
        await route.abort('failed')
      })
      try {
        await edit('-- B')
        await expect.poll(async () => (await post('load')).text).toBe('-- B')
        await edit('-- C')
        assert.deepEqual(await draftTexts(page), ['-- C'])
      } finally {
        release.resolve()
      }
      await expect(page.getByText('Saved', { exact: true })).toBeVisible()
      const saved = await post('load')
      assert.equal(saved.id, opening.id)
      assert.equal(saved.text, '-- C')
      assert.equal(saved.digest, '2')
      assert.deepEqual(
        attempts.map((a) => [a.text, a.base, a.kind]),
        [
          ['-- B', '0', 'manual'],
          ['-- B', '0', 'manual'],
          ['-- C', '1', 'manual'],
        ],
      )
      assert.deepEqual(await draftTexts(page), [])
      await expect(page.locator('#code .view-lines')).toContainText('C')
      assert.deepEqual(
        await page.evaluate(() =>
          Object.keys(sessionStorage)
            .filter((k) => k.startsWith('desk.history.'))
            .flatMap((k) => JSON.parse(sessionStorage[k]).map((r) => r.text)),
        ),
        ['-- B', ''],
      )
    },
  )

  await t.test(
    'committed close with interrupted read locks the old editor',
    async (t) => {
      const { page, port, restart, edit } = await launch(t)
      await selected(page, 'Worksheet 1')
      const { post, opening } = await connect(port)
      await edit('-- first')
      await expect(page.getByText('Saved', { exact: true })).toBeVisible()
      await button(page, 'New worksheet').click()
      await selected(page, 'Worksheet 2')
      await edit('-- second')
      await expect(page.getByText('Saved', { exact: true })).toBeVisible()
      await restart()
      await selected(page, 'Worksheet 2')
      let reads = 0
      const release = Promise.withResolvers()
      await page.route('**/api/read', async (route) => {
        if (++reads === 1)
          return route.fulfill({
            status: 503,
            json: { error: 'Read interrupted' },
          })
        await release.promise
        await route.continue()
      })
      await button(page, 'Close worksheet').click()
      try {
        await expect.poll(() => reads).toBe(2)
        assert.equal((await post('load')).id, opening.id)
        await editor(page).focus()
        await page.keyboard.insertText('forbidden')
        await expect(page.locator('#code .view-lines')).not.toContainText(
          'forbidden',
        )
        assert.deepEqual(await draftTexts(page), [])
      } finally {
        release.resolve()
      }
      await selected(page, 'Worksheet 1')
      await expect(button(page, 'Worksheet 2')).toHaveCount(0)
      await expect(page.locator('#code .view-lines')).toContainText('first')
      await edit('-- resumed')
      await expect
        .poll(async () => (await post('load')).text)
        .toBe('-- resumed')
    },
  )

  await t.test(
    'lost duplicate response creates exactly one independent copy',
    async (t) => {
      const { page, port, edit } = await launch(t)
      await selected(page, 'Worksheet 1')
      const { post, opening } = await connect(port)
      await edit('-- original')
      await expect(page.getByText('Saved', { exact: true })).toBeVisible()
      let changes = 0
      await page.route('**/api/change', async (route) => {
        changes++
        const result = await route.fetch()
        assert.equal(result.status(), 200)
        await route.abort('failed')
      })
      await menu(page, 'Duplicate')
      await selected(page, 'Worksheet 1 copy')
      const copy = await post('load')
      assert.notEqual(copy.id, opening.id)
      assert.equal(copy.text, '-- original')
      assert.equal(changes, 1)
      await expect(
        page
          .getByRole('group', { name: 'Worksheets' })
          .locator('button[aria-pressed]'),
      ).toHaveCount(2)
      await edit('-- changed')
      await expect
        .poll(async () => (await post('load')).text)
        .toBe('-- changed')
      assert.equal((await post('read', { id: opening.id })).text, '-- original')
    },
  )

  await t.test(
    'takeover during reconciliation keeps the former writer frozen',
    async (t) => {
      const { page, port } = await launch(t)
      await selected(page, 'Worksheet 1')
      const { post } = await connect(port)
      const release = Promise.withResolvers()
      let held = false
      await page.route(
        '**/api/change',
        async (route) => {
          await route.fetch()
          await route.abort('failed')
        },
        { times: 1 },
      )
      await page.route('**/api/read', async (route) => {
        const result = await route.fetch()
        held = true
        await release.promise
        await route.fulfill({ response: result })
      })
      await button(page, 'New worksheet').click()
      try {
        await expect.poll(() => held).toBe(true)
        const client = crypto.randomUUID()
        const { generation } = await post('access', { mode: 'open', client })
        const next = await post('access', { mode: 'take', client, generation })
        assert.equal(next.writer, true)
      } finally {
        release.resolve()
      }
      await expect(page.getByText(/This copy is frozen/).first()).toBeVisible()
      await editor(page).focus()
      await page.keyboard.insertText('forbidden')
      await expect(page.locator('#code .view-lines')).not.toContainText(
        'forbidden',
      )
      assert.deepEqual(await draftTexts(page), [])
    },
  )

  // Read the intended pair independently of the controls under test.
  const paletteColors = (page) =>
    page.evaluate(() => {
      const probe = document.createElement('span')
      document.body.append(probe)
      function color(token) {
        probe.style.color = 'var(--' + token + ')'
        return getComputedStyle(probe).color
      }
      const pair = {
        primary: color('accent'),
        secondary: color('secondary'),
        card: color('card'),
      }
      probe.remove()
      return pair
    })

  await t.test(
    'Trash follows each light and dark palette on a tablet',
    async (t) => {
      const { page, edit } = await launch(t, undefined, {
        viewport: { width: 820, height: 1180 },
        hasTouch: true,
      })
      const tap = (name) => button(page, name).tap()
      await selected(page, 'Worksheet 1')
      await edit('-- check the palette')
      await expect(page.getByText('Saved', { exact: true })).toBeVisible()
      await tap('New worksheet')
      await selected(page, 'Worksheet 2')
      await tap('Close Worksheet 1')
      await expect(button(page, 'Worksheet 1')).toHaveCount(0)
      for (const mode of ['Light', 'Dark']) {
        const colors = new Set()
        for (const palette of ['Jade', 'Azure', 'Sienna', 'Iris']) {
          await tap('Settings')
          await tap(mode)
          await tap(palette)
          await selected(page, palette)
          const { primary, secondary, card } = await paletteColors(page)
          assert.notEqual(primary, secondary)
          const chip = button(page, palette).locator('.chip')
          const preview = await chip.evaluate(
            (el) => getComputedStyle(el).backgroundImage,
          )
          assert.ok(preview.includes(primary) && preview.includes(secondary))
          await tap('Trash')
          const empty = button(page, 'Empty Trash…')
          const remove = button(page, 'Delete Worksheet 1 permanently')
          await expect(
            page.getByTitle('Reopen Worksheet 1').locator('svg'),
          ).toHaveCSS('color', primary)
          for (const [trigger, action] of [
            [remove, 'Delete permanently'],
            [empty, 'Empty Trash'],
          ]) {
            await expect(trigger).toHaveCSS('color', secondary)
            await expect(trigger.locator('svg')).toHaveCSS('color', secondary)
            await trigger.hover()
            await expect(trigger).toHaveCSS('color', secondary)
            await trigger.tap()
            const confirm = button(page, action)
            await expect(confirm).toHaveCSS('background-color', secondary)
            await expect(confirm).toHaveCSS('color', card)
            await tap('Cancel')
          }
          colors.add(secondary)
          await tap('Dismiss')
        }
        assert.equal(colors.size, 4)
      }
    },
  )
  await t.test(
    'dark reload uses the last palette before the editor and while waiting for PostgreSQL',
    async (t) => {
      const { page, server } = await launch(t)
      await selected(page, 'Worksheet 1')
      await button(page, 'Settings').click()
      await button(page, 'Iris').click()
      await button(page, 'Dark').click()
      await expect(page.getByText('Saved to Playground')).toBeVisible()
      const root = page.locator('html')
      const paper = await root.evaluate(
        (el) => getComputedStyle(el).backgroundColor,
      )
      const check = async () => {
        await expect(root).toHaveAttribute('data-palette', 'Iris')
        await expect(root).toHaveClass(/dark/)
        await expect(root).toHaveCSS('background-color', paper)
      }
      const bundle = Promise.withResolvers()
      const database = Promise.withResolvers()
      // Intercepting traffic in Chromium can interrupt the outgoing page's
      // keepalive release. Delay only the two responses on the fixture server.
      const [serveRequest] = server.listeners('request')
      server.off('request', serveRequest)
      server.on('request', async (req, res) => {
        if (req.url.startsWith('/index-') && req.url.endsWith('.js'))
          await bundle.promise
        if (req.url === '/api/load') await database.promise
        return serveRequest.call(server, req, res)
      })
      try {
        await page.reload({ waitUntil: 'commit' })
        await expect(page.locator('#opening')).toHaveCSS('opacity', '1')
        await check()
        bundle.resolve()
        await expect(page.locator('#opening')).toHaveCount(0)
        await expect(button(page, 'Settings')).toHaveAttribute(
          'aria-current',
          'page',
        )
        await check()
      } finally {
        bundle.resolve()
        database.resolve()
      }
      await expect(button(page, 'Trash')).toBeVisible()
      await check()
    },
  )
  await t.test(
    'Alpha 5 choices seed shared settings once, focus remains local and takeover reloads preferences',
    async (t) => {
      const { page, url, port } = await launch(
        t,
        undefined,
        {},
        async (context) => {
          await context.addInitScript(() => {
            localStorage.setItem('desk.palette', 'Sienna')
            localStorage.setItem('desk.proofSize', '22')
            localStorage.setItem('desk.focus', 'on')
          })
        },
      )
      const click = (name) => button(page, name).click()
      const saved = () =>
        expect(page.getByText('Saved to Playground')).toBeVisible()
      await selected(page, 'Worksheet 1')
      await selected(page, 'Focus mode')
      await click('Settings')
      await selected(page, 'Sienna')
      await expect(page.getByText('22 px')).toBeVisible()
      await click('Iris')
      await page.getByLabel('Proof display').selectOption('Plain')
      await click('Editor')
      await page.getByLabel('Preamble', { exact: true }).selectOption('Custom')
      const text = 'import Std\n\n-- settings · α\n'
      await page.getByLabel('Worksheet preamble').fill(text)
      await click('Playground')
      await click('New worksheet')
      await selected(page, 'Worksheet 2')
      const { post } = await connect(port)
      assert.equal((await post('load')).text, text)
      await click('Close worksheet')
      await selected(page, 'Worksheet 1')
      assert.equal((await post('load')).text, '')
      await click('Settings')
      await click('Storage & recovery')
      await expect(page.getByText(/0 in Trash/)).toBeVisible()
      await page.getByLabel('Retention').selectOption('14')
      await saved()
      const second = await browser.newPage()
      t.after(() => second.close())
      await second.goto(url)
      await expect(button(second, 'Take over')).toBeVisible()
      await expect(button(second, 'Focus mode')).toHaveAttribute(
        'aria-pressed',
        'false',
      )
      await selected(second, 'Plain text')
      await button(second, 'Settings').click()
      await selected(second, 'Iris')
      await button(second, 'Storage & recovery').click()
      await expect(second.getByLabel('Retention')).toHaveValue('14')
      await expect(second.getByLabel('Retention')).toBeDisabled()
      await button(second, 'Playground').click()
      await click('Reset')
      await saved()
      await expect(page.getByLabel('Retention')).toHaveValue('7')
      await button(second, 'Take over').click()
      await button(second, 'Take over editing').click()
      await expect(button(second, 'New worksheet')).toBeVisible()
      await button(second, 'Settings').click()
      await button(second, 'Storage & recovery').click()
      await expect(second.getByLabel('Retention')).toHaveValue('7')
      await button(second, 'Editor').click()
      await expect(second.getByLabel('Worksheet preamble')).toHaveValue(text)
      await button(second, 'Reset').click()
      await button(second, 'Cancel').click()
      await expect(second.getByLabel('Worksheet preamble')).toHaveValue(text)
      await button(second, 'Reset').click()
      await button(second, 'Reset editor').click()
      await expect(second.getByLabel('Preamble', { exact: true })).toHaveValue(
        'Empty',
      )
      await button(second, 'Appearance').click()
      await selected(second, 'Iris')
      await expect(second.getByText('Saved to Playground')).toBeVisible()
    },
  )
  await t.test(
    'editor settings apply to existing and future models without changing their source or undo',
    async (t) => {
      const { page, port, edit } = await launch(t)
      const { post } = await connect(port)
      const click = (name) => button(page, name).click()
      const toggle = (name) =>
        page.getByRole('switch', { name, exact: true }).click()
      await selected(page, 'Worksheet 1')
      await edit('-- keep')
      await expect.poll(async () => (await post('load')).text).toBe('-- keep')
      await click('New worksheet')
      await selected(page, 'Worksheet 2')
      await click('Settings')
      await click('Editor')
      await page.getByLabel('Indentation').selectOption('4')
      await page.getByLabel('Line spacing').selectOption('Relaxed')
      await click('Display')
      await toggle('Line numbers')
      await toggle('Minimap')
      await click('Typing')
      await toggle('Unicode abbreviations')
      await toggle('Bracket pairing')
      await expect(page.getByText('Saved to Playground')).toBeVisible()
      await click('Playground')
      const exercise = async () => {
        await expect(page.locator('#code .line-numbers')).toHaveCount(0)
        await expect(page.locator('#code .minimap').first()).toBeVisible()
        await editor(page).focus()
        await page.keyboard.press('Control+a')
        await page.keyboard.press('Backspace')
        await page.keyboard.press('Tab')
        await page.keyboard.type('\\r (')
        await page.keyboard.press('Control+s')
        await expect
          .poll(async () => (await post('load')).text)
          .toBe('    \\r (')
      }
      await click('Worksheet 1')
      await selected(page, 'Worksheet 1')
      // The editor switches immediately. The server's active worksheet
      // changes only when the selection request completes.
      await expect(button(page, 'Worksheet 1')).toBeEnabled()
      assert.equal((await post('load')).text, '-- keep')
      await editor(page).focus()
      await page.keyboard.press('Control+z')
      await expect(page.locator('#code .view-lines')).not.toContainText('keep')
      await exercise()
      await click('New worksheet')
      await selected(page, 'Worksheet 3')
      await exercise()
      await click('Settings')
      await click('Editor')
      await click('Reset')
      await expect(page.getByText('Saved to Playground')).toBeVisible()
      await click('Playground')
      await editor(page).focus()
      await page.keyboard.press('Control+a')
      await page.keyboard.type('\\r')
      await page.keyboard.press('Tab')
      await page.keyboard.press('Control+s')
      await expect.poll(async () => (await post('load')).text).toBe('→')
    },
  )
  await t.test(
    'settings save failure is visible, retries after lost reply and never substitutes an old template',
    async (t) => {
      const { page, port } = await launch(t)
      const click = (name) => button(page, name).click()
      await selected(page, 'Worksheet 1')
      await click('Settings')
      await click('Editor')
      await page.getByLabel('Preamble', { exact: true }).selectOption('Custom')
      await expect(page.getByText('Saved to Playground')).toBeVisible()
      await page.route(
        '**/api/preferences',
        async (route) => {
          await route.fetch()
          await route.abort()
        },
        { times: 1 },
      )
      await page.getByLabel('Worksheet preamble').fill('-- retained')
      await expect(button(page, 'Retry settings')).toBeVisible()
      await click('Retry settings')
      await expect(page.getByText('Saved to Playground')).toBeVisible()
      await click('Playground')
      await click('New worksheet')
      await selected(page, 'Worksheet 2')
      const { post } = await connect(port)
      assert.equal((await post('load')).text, '-- retained')
    },
  )
  await t.test(
    'a normal stop leaves the next launch editable before lease timeout',
    async (t) => {
      const { page, edit, port, url, restart } = await launch(t)
      await edit('-- before stop')
      await expect(page.getByText('Saved', { exact: true })).toBeVisible()
      await button(page, 'Settings').click()
      await button(page, 'Iris').click()
      await restart()
      await selected(page, 'Appearance')
      await expect(page.locator('html')).toHaveAttribute('data-palette', 'Iris')
      await button(page, 'Playground').click()
      await expect(button(page, 'New worksheet')).toBeVisible()
      await expect(page.locator('#code .view-lines')).toContainText(
        'before stop',
      )
      await edit('-- after restart')
      const { post } = await connect(port)
      await expect
        .poll(async () => (await post('load')).text)
        .toBe('-- after restart')
      const second = await page.context().newPage()
      await second.goto(url)
      await expect(button(second, 'Take over')).toBeVisible()
    },
  )
  await t.test(
    'touch navigation survives rotation and Settings reload',
    async (t) => {
      const { page, url } = await launch(t, undefined, {
        hasTouch: true,
        isMobile: true,
        viewport: { width: 1032, height: 1376 },
      })
      const tap = (name) => button(page, name).tap()
      await tap('New worksheet')
      await selected(page, 'Worksheet 2')
      for (const [width, height] of [
        [1032, 1376],
        [1376, 1032],
        [820, 1180],
        [1180, 820],
      ]) {
        await page.setViewportSize({ width, height })
        await tap('Worksheet 1')
        await selected(page, 'Worksheet 1')
        await tap('Focus mode')
        await selected(page, 'Focus mode')
        const close = await button(page, 'Close worksheet').boundingBox()
        assert.ok(close.width >= 40 && close.height >= 40)
        await tap('Worksheet 2')
        await selected(page, 'Worksheet 2')
        await tap('Focus mode')
        await tap('Settings')
        await tap('Shortcuts')
        await selected(page, 'Shortcuts')
        await tap('Playground')
        await selected(page, 'Worksheet 2')
        assert.ok(
          await page.evaluate(() =>
            ['header', '.documents', '.viewer .bar', '.playPage'].every(
              (selector) => {
                const el = document.querySelector(selector)
                return el.scrollWidth <= el.clientWidth + 1
              },
            ),
          ),
        )
      }
      await tap('Settings')
      await tap('Editor')
      await tap('Display')
      await page.reload()
      await selected(page, 'Editor')
      await selected(page, 'Display')
      await tap('Storage & recovery')
      await expect(page.getByLabel('Retention')).toBeVisible()
      await tap('Shortcuts')
      await page.reload()
      await selected(page, 'Shortcuts')
      await expect(button(page, 'Trash')).toBeVisible()
      const second = await page.context().newPage()
      await second.goto(url)
      await expect(button(second, 'Take over')).toBeVisible()
      await tap('Playground')
      await selected(page, 'Worksheet 2')
      await tap('Close worksheet')
      await selected(page, 'Worksheet 1')
    },
  )
  await t.test(
    'suspension survives editing, switching and refresh while the loaded limit protects undo',
    async (t) => {
      const { page, edit, port } = await launch(t)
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
      const { page, edit } = await launch(t)
      await selected(page, 'Worksheet 1')
      await edit('-- keep me')
      await expect(page.getByText('Saved', { exact: true })).toBeVisible()
      await button(page, 'New worksheet').click()
      await selected(page, 'Worksheet 2')
      await edit('-- active')
      await expect(page.getByText('Saved', { exact: true })).toBeVisible()
      await button(page, 'Focus mode').click()
      const title = button(page, 'Worksheet 1')
      const close = button(page, 'Close Worksheet 1')
      const tab = title.locator('..')
      const transparent = 'rgba(0, 0, 0, 0)'
      await title.hover()
      await expect(tab).not.toHaveCSS('background-color', transparent)
      await expect(title).toHaveCSS('background-color', transparent)
      const highlight = await tab.evaluate(
        (el) => getComputedStyle(el).backgroundColor,
      )
      await close.hover()
      await expect(tab).toHaveCSS('background-color', highlight)
      await expect(close).toHaveCSS('background-color', transparent)
      await close.click()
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
        .getByRole('button', { name: /Worksheet 1.*Expires/ })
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
    const { page, port, edit } = await launch(t)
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
      const { page, port, edit } = await launch(t)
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
      const { page, port, edit, url } = await launch(t)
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
      const { primary, secondary } = await paletteColors(page)
      const discard = button(page, 'Discard draft')
      await expect(discard).toHaveCSS('color', secondary)
      await expect(button(page, 'Restore copy')).toHaveCSS(
        'background-color',
        primary,
      )
      await discard.click()
      await expect(button(page, 'Discard permanently')).toHaveCSS(
        'background-color',
        secondary,
      )
      await button(page, 'Cancel').click()
      await expect(page.getByLabel('Revision preview')).toHaveValue('-- draft')
      assert.equal((await post('load')).text, '-- newer')
    },
  )
  await t.test(
    'tablet Trash deletes one worksheet and keeps the other available to reopen',
    async (t) => {
      const { page, edit } = await launch(t, undefined, {
        viewport: { width: 820, height: 1180 },
        hasTouch: true,
      })
      const tap = (name) => button(page, name).tap()
      for (const i of [1, 2]) {
        await selected(page, 'Worksheet ' + i)
        await edit('-- proof ' + i)
        await expect(page.getByText('Saved', { exact: true })).toBeVisible()
        await tap('New worksheet')
      }
      await selected(page, 'Worksheet 3')
      const title = 'W'.repeat(120)
      await tap('Worksheet 1')
      await menu(page, 'Rename')
      await page.getByLabel('Worksheet title').fill(title)
      await tap('Rename')
      await selected(page, title)
      await tap('Worksheet 3')
      await tap('Close ' + title)
      await tap('Close Worksheet 2')
      await expect(button(page, 'Worksheet 2')).toHaveCount(0)
      await tap('Trash')
      const remove = 'Delete ' + title + ' permanently'
      await expect(
        page.getByText('2 worksheets', { exact: true }),
      ).toBeVisible()
      await tap(remove)
      const dialog = page.getByRole('dialog', { name: 'Delete worksheet?' })
      await expect(dialog).toContainText('“' + title + '”')
      assert.ok(
        await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth),
      )
      await page.keyboard.press('Escape')
      await expect(dialog).toHaveCount(0)
      await tap(remove)
      await tap('Cancel')
      await tap(remove)
      await tap('Delete permanently')
      await expect(button(page, remove)).toHaveCount(0)
      await expect(page.getByText('1 worksheet', { exact: true })).toBeVisible()
      await page.getByRole('button', { name: /Worksheet 2.*Expires/ }).tap()
      await selected(page, 'Worksheet 2')
      await expect(page.locator('#code .view-lines')).toContainText('proof 2')
      await tap('Trash')
      await expect(page.getByText('Trash is empty.')).toBeVisible()
      await expect(button(page, 'Empty Trash…')).toHaveCount(0)
    },
  )
  await t.test(
    'Trash confirmation, portable ZIP, verified backup and restore on a tablet',
    async (t) => {
      const { page, edit, port } = await launch(t, undefined, {
        viewport: { width: 820, height: 1180 },
        hasTouch: true,
      })
      const tap = (name) => button(page, name).tap()
      const saved = () =>
        expect(page.getByText('Saved', { exact: true })).toBeVisible()
      await selected(page, 'Worksheet 1')
      await edit('-- portable α')
      await saved()
      await tap('New worksheet')
      await selected(page, 'Worksheet 2')
      await edit('-- second')
      await saved()
      await tap('Close Worksheet 1')
      await expect(button(page, 'Worksheet 1')).toHaveCount(0)
      await tap('Settings')
      await tap('Storage & recovery')
      await page.getByLabel('Daily copies').selectOption('14')
      await expect(page.getByText('Saved to Playground')).toBeVisible()
      await tap('Back up now')
      await expect(page.getByText(/Verified copy saved/)).toBeVisible()
      const download = page.waitForEvent('download')
      await tap('Export ZIP')
      const path = await (await download).path()
      await page
        .getByLabel('Playground ZIP')
        .setInputFiles({
          name: 'broken.zip',
          mimeType: 'application/zip',
          buffer: Buffer.from('oops'),
        })
      await expect(page.getByText(/Invalid or incompatible/)).toBeVisible()
      await tap('Trash')
      await tap('Empty Trash…')
      await tap('Cancel')
      await expect(page.getByText('Worksheet 1', { exact: true })).toBeVisible()
      await tap('Empty Trash…')
      await tap('Empty Trash')
      await tap('Trash')
      await expect(page.getByText('Trash is empty.')).toBeVisible()
      await tap('Dismiss')
      await edit('-- after export')
      await saved()
      await tap('Settings')
      await tap('Storage & recovery')
      const choose = () => page.getByLabel('Playground ZIP').setInputFiles(path)
      await choose()
      await expect(
        page.getByText(/1 open · 1 in Trash · 0 expired/),
      ).toBeVisible()
      await tap('Cancel')
      assert.equal((await connect(port)).opening.text, '-- after export')
      await choose()
      await Promise.all([page.waitForEvent('load'), tap('Replace Playground')])
      await expect(page.getByLabel('Daily copies')).toHaveValue('14')
      await expect(page.getByText(/1 open · 1 in Trash/)).toBeVisible()
      assert.equal((await connect(port)).opening.text, '-- second')
      await tap('Playground')
      await tap('History')
      await expect(page.getByText(/Earlier copies will appear/)).toBeVisible()
      await tap('Close history')
      await tap('Trash')
      await page.getByRole('button', { name: /Worksheet 1.*Expires/ }).tap()
      await selected(page, 'Worksheet 1')
      await expect(page.locator('#code .view-lines')).toContainText('portable')
    },
  )
})
