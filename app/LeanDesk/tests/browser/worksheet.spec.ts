import { test as base, expect, type Page } from '@playwright/test'
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:net'
import { once } from 'node:events'
import { createInterface } from 'node:readline'

const original = readFileSync('tests/Example.lean', 'utf8').replace(/\r/g, '')
const test = base.extend<{ desk: { file: string; url: string } }>({
  desk: async ({ page }, use) => {
    const root = mkdtempSync(join(tmpdir(), 'LeanDesk UI α '))
    const data = join(root, 'data')
    const file = join(data, 'Practice', 'Workspace.lean')
    const old = join(root, 'previous.lean')
    writeFileSync(old, original)
    const socket = createServer()
    socket.listen(0, '127.0.0.1')
    await once(socket, 'listening')
    const address = socket.address()
    if (!address || typeof address === 'string') throw Error('No TCP address')
    const port = String(address.port)
    socket.close()
    await once(socket, 'close')
    const url = 'http://127.0.0.1:' + port + '/'
    const entry = process.env.LEANDESK_TEST_DEV
      ? ['--import', 'tsx', 'scripts/dev.mjs']
      : ['server/dist/index.mjs']
    const proc = spawn(
      process.execPath,
      [...entry, '--data', data, '--port', port, '--import', old],
      { stdio: ['ignore', 'pipe', 'inherit', 'ipc'] },
    )
    const exited = once(proc, 'exit')
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('dialog', (d) => d.accept())
    try {
      const lines = createInterface({ input: proc.stdout! })
      for await (const line of lines)
        if (line.includes('Keep this window')) break
      await page.goto(url)
      await exampleGoal(page)
      await expect(page.getByText('No errors or warnings')).toBeVisible()
      await use({ file, url })
      expect(readFileSync(old, 'utf8')).toBe(original)
      expect(errors).toEqual([])
    } finally {
      await page.close().catch(() => {})
      // Let the desk drain its own Lean processes before removing the data.
      if (proc.connected) proc.disconnect()
      const watchdog = setTimeout(() => proc.kill('SIGKILL'), 20000)
      try {
        const [code, signal] = await exited
        expect(signal, 'Desk shut down without a forced kill').toBeNull()
        expect(code, 'Desk exit code').toBe(0)
      } finally {
        clearTimeout(watchdog)
        await rm(root, { recursive: true, force: true, maxRetries: 10 })
      }
    }
  },
})
async function edit(page: Page, source: string) {
  await page.getByRole('textbox', { name: 'Lean worksheet' }).focus()
  await page.keyboard.press('Control+a')
  await page.keyboard.insertText(source)
}

test('Folio keeps the proof and mode while switching layouts', async ({
  page,
  desk,
}) => {
  expect(desk.file).toBeTruthy()
  await page.getByRole('button', { name: 'Trace', exact: true }).click()
  const steps = page
    .getByRole('list', { name: 'Proof steps' })
    .getByRole('button')
  await expect(steps).toHaveCount(3)
  await expect(steps.nth(1)).toHaveAttribute('aria-current', 'step')
  await steps.last().click()
  await expect(steps.last()).toHaveAttribute('aria-current', 'step')
  await page.getByRole('button', { name: 'Plain text' }).click()
  await expect(steps.first()).toContainText('X Y Z : Type')
  await page.getByRole('button', { name: 'Use dark mode', exact: true }).click()
  await page.getByRole('button', { name: 'Goal', exact: true }).click()
  await expect(page.getByText('No goals at this position')).toBeVisible()
  await expect(page.locator('html')).toHaveClass('dark')
  await page.reload()
  await expect(
    page.getByRole('button', { name: 'Plain text' }),
  ).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('html')).toHaveClass('dark')
})
test('history restores the original and preserves a competing disk edit', async ({
  page,
  desk,
}) => {
  await edit(page, 'example : True := by sorry')
  await expect(page.getByText('0 errors · 1 warning')).toBeVisible()
  await expect.poll(() => readFileSync(desk.file, 'utf8')).toContain('sorry')
  await page.getByRole('button', { name: 'History' }).click()
  await expect(page.getByLabel('Revision preview')).toHaveValue(original)
  await page.getByRole('button', { name: 'Restore copy' }).click()
  await page.getByRole('button', { name: 'Restore worksheet' }).click()
  await expect.poll(() => readFileSync(desk.file, 'utf8')).toBe(original)
  writeFileSync(desk.file, '-- external')
  await expect(page.getByText('Saving paused')).toBeVisible()
  await page.getByRole('button', { name: 'Reload disk copy' }).click()
  const confirmation = page.getByRole('dialog', {
    name: 'Reload the disk copy?',
  })
  await confirmation.getByRole('button', { name: 'Cancel' }).click()
  await expect(confirmation).toHaveCount(0)
  await edit(page, '-- competing change')
  await expect(page.getByText('Saving paused')).toBeVisible()
  expect(readFileSync(desk.file, 'utf8')).toBe('-- external')
})
test('failed save preserves the draft and allows live checking', async ({
  page,
  desk,
}) => {
  await page.route('**/api/save', (r) => r.abort())
  const source = 'example : True := by\n  trivial'
  await edit(page, source)
  await expect(page.getByText(/Retrying save/)).toBeVisible()
  await expect(page.getByText('No goals at this position')).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('Revision preview')).toHaveValue(source)
  expect(readFileSync(desk.file, 'utf8')).toBe(original)
  await page.getByRole('button', { name: 'Discard draft' }).click()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByLabel('Revision preview')).toHaveValue(source)
  await page.unroute('**/api/save')
  await page.getByRole('button', { name: 'Restore copy' }).click()
  await page.getByRole('button', { name: 'Restore worksheet' }).click()
  await expect.poll(() => readFileSync(desk.file, 'utf8')).toBe(source)
})

test('cursor navigation keeps Goal and Trace mounted and labels their actual position', async ({
  page,
  desk,
}) => {
  expect(desk.file).toBeTruthy()
  const state = page.locator('.viewer .state')
  const rail = page.locator('.viewer .rail')
  const copy = rail.getByRole('button', { name: 'Copy', exact: true })
  const goal = Promise.withResolvers<void>()
  await page.route(
    '**/api/goal',
    async (route) => {
      await goal.promise
      await route.continue()
    },
    { times: 1 },
  )
  const requested = page.waitForRequest('**/api/goal')
  await page.keyboard.press('ArrowDown')
  await requested
  await expect(page.locator('.editor .rail')).toContainText('Ln 8')
  await expect(rail).toContainText('Ln 7')
  await expect(state).toContainText('Current goal')
  await expect(copy).toBeDisabled()
  await expect(state).toHaveAttribute('aria-busy', 'true')
  goal.resolve()
  await expect(state).toContainText('No goals at this position')
  await expect(copy).toBeEnabled()
  await page.getByRole('button', { name: 'Trace', exact: true }).click()
  const steps = state.getByRole('listitem').getByRole('button')
  await expect(steps.last()).toHaveAttribute('aria-current', 'step')
  const trace = Promise.withResolvers<void>()
  await page.route(
    '**/api/trace',
    async (route) => {
      await trace.promise
      await route.continue()
    },
    { times: 1 },
  )
  const next = page.waitForRequest('**/api/trace')
  await steps.nth(1).click()
  await next
  await expect(steps.last()).toHaveAttribute('aria-current', 'step')
  await expect(rail).toContainText('Ln 8')
  await expect(copy).toBeDisabled()
  await expect(state).not.toContainText('Preparing Trace')
  trace.resolve()
  await expect(steps.nth(1)).toHaveAttribute('aria-current', 'step')
  await expect(rail).toContainText('Ln 7')
  await expect(copy).toBeEnabled()
  const sync = Promise.withResolvers<void>()
  await page.route(
    '**/api/sync',
    async (route) => {
      await sync.promise
      await route.continue()
    },
    { times: 1 },
  )
  await page.keyboard.insertText(' ')
  await expect(steps).toHaveCount(0)
  await expect(copy).toBeDisabled()
  sync.resolve()
  await expect(steps).toHaveCount(3)
})

test('History groups rapid saves, previews individual versions and cancels restoration', async ({
  page,
  desk,
}) => {
  for (const source of ['-- first', '-- second', '-- third']) {
    await edit(page, source)
    await page.keyboard.press('Control+s')
    await expect.poll(() => readFileSync(desk.file, 'utf8')).toBe(source)
  }
  await page.getByRole('button', { name: 'History' }).click()
  const menu = page.getByRole('combobox', { name: 'Revision' })
  await expect(menu.locator('option')).toHaveCount(2)
  await page.getByRole('button', { name: 'All saves' }).click()
  await expect(menu.locator('option')).toHaveCount(3)
  await menu.selectOption({ index: 1 })
  const preview = page.getByLabel('Revision preview')
  await expect(preview).toHaveValue('-- first')
  await page.getByRole('button', { name: 'Restore copy' }).click()
  await expect(
    page.getByRole('dialog', { name: 'Restore this copy?' }),
  ).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(preview).toBeVisible()
  await expect(preview).toHaveValue('-- first')
  expect(readFileSync(desk.file, 'utf8')).toBe('-- third')
  await page.getByRole('button', { name: 'Checkpoints' }).click()
  await expect(preview).toHaveValue('-- second')
  await menu.selectOption({ index: 1 })
  await expect(preview).toHaveValue(original)
})

test('offline checks and retries share a warning and recover after reconnect', async ({
  page,
  desk,
}) => {
  await page.route('**/api/**', (route) => route.abort())
  await edit(page, '-- offline draft')
  const warning = page.locator('.banner')
  await expect(page.getByText(/Check paused/)).toBeVisible()
  await expect(warning).toHaveText(
    'Local server unavailable. Check the terminal. Retrying save.',
  )
  expect(readFileSync(desk.file, 'utf8')).toBe(original)
  await page.unroute('**/api/**')
  await expect
    .poll(() => readFileSync(desk.file, 'utf8'))
    .toBe('-- offline draft')
  await expect(warning).toHaveCount(0)
  await expect(page.getByText(/Connected/)).toBeVisible()
})

test('Folio search finds both rewrites and keeps replace available', async ({
  page,
  desk,
}) => {
  const find = page.locator('#code .find-widget')
  await page.keyboard.press('Control+f')
  await expect(find).toHaveClass(/visible/)
  await page.keyboard.insertText('rw')
  await expect(find.locator('.matchesCount')).toContainText('of 2')
  await page.keyboard.press('Enter')
  await expect(find.locator('.matchesCount')).toContainText('of 2')
  await page.keyboard.press('Escape')
  await expect(find).not.toHaveClass(/visible/)
  await page.keyboard.press('Control+h')
  await expect(find.locator('.replace-part')).toBeVisible()
  await page.keyboard.press('Escape')
  expect(readFileSync(desk.file, 'utf8')).toBe(original)
})

test('hover reads a local hypothesis and library documentation from Lean', async ({
  page,
  desk,
}) => {
  const hover = page.locator('.monaco-hover:visible')
  // Monaco can merge neighboring tokens with the same color.
  async function hoverWord(line: number, word: string) {
    const point = await page
      .locator('.view-line')
      .nth(line)
      .evaluate((el, word) => {
        const nodes = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
        for (let node = nodes.nextNode(); node; node = nodes.nextNode()) {
          const start = node.textContent?.indexOf(word) ?? -1
          if (start < 0) continue
          const range = document.createRange()
          range.setStart(node, start)
          range.setEnd(node, start + 1)
          const rect = range.getBoundingClientRect()
          return {
            x: rect.left + rect.width / 2,
            y: rect.top + rect.height / 2,
          }
        }
        throw Error('Missing token ' + word)
      }, word)
    await page.mouse.move(point.x, point.y)
  }
  await hoverWord(6, 'h')
  await expect(hover).toContainText('h₁ : a = b')
  await page.getByRole('button', { name: 'Use dark mode', exact: true }).click()
  await edit(page, '#check List.map')
  await expect(page.getByText('No errors or warnings')).toBeVisible()
  await hoverWord(0, 'map')
  await expect(hover).toContainText('List.map')
  await expect(hover).toContainText('Applies a function')
  await expect
    .poll(() => readFileSync(desk.file, 'utf8'))
    .toBe('#check List.map')
})

test('comment toggles preserve indentation, selection and undo', async ({
  page,
  desk,
}) => {
  const code = page.locator('.view-line')
  const line = async (n: number) =>
    (await code.nth(n).textContent())?.replaceAll('\u00a0', ' ')
  await page.keyboard.press('Home')
  await page.keyboard.press('Shift+End')
  await page.keyboard.press('Alt+Shift+a')
  await expect.poll(() => line(6)).toBe('  /- rw [h₁] -/')
  await page.keyboard.press('Alt+Shift+a')
  await expect.poll(() => line(6)).toBe('  rw [h₁]')
  await page.keyboard.press('Shift+ArrowDown')
  await page.keyboard.press('Control+/')
  await expect.poll(() => line(6)).toBe('  -- rw [h₁]')
  await expect.poll(() => line(7)).toBe('  -- rw [h₂]')
  await page.keyboard.press('Control+/')
  await expect.poll(() => line(7)).toBe('  rw [h₂]')
  await page.keyboard.press('Control+z')
  await expect.poll(() => line(7)).toBe('  -- rw [h₂]')
  await page.keyboard.press('Control+z')
  await expect.poll(() => line(6)).toBe('  rw [h₁]')
  await page.keyboard.press('Control+s')
  await expect(page.getByText('Saved', { exact: true })).toBeVisible()
  expect(readFileSync(desk.file, 'utf8')).toBe(original)
})

test('Copy distinguishes pending file checks from a clean worksheet', async ({
  page,
  desk,
}) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], {
    origin: new URL(desk.url).origin,
  })
  const gate = Promise.withResolvers<void>()
  const copy = page.getByRole('button', { name: 'Copy', exact: true })
  // Windows can return CRLF even when writeText received LF. Keep all
  // other whitespace significant, including the blank line between sections.
  const clipboard = async () =>
    (await page.evaluate(() => navigator.clipboard.readText())).replace(
      /\r\n/g,
      '\n',
    )
  await page.route(
    '**/api/diagnostics',
    async (route) => {
      await gate.promise
      await route.continue()
    },
    { times: 1 },
  )
  try {
    await edit(page, 'example : True := by trivial')
    await expect(page.getByText('No goals at this position')).toBeVisible()
    await copy.click()
    await expect.poll(clipboard).toContain('Messages\nChecking file…')
  } finally {
    gate.resolve()
  }
  await expect(page.getByText('No errors or warnings')).toBeVisible()
  await copy.click()
  await expect
    .poll(clipboard)
    .toContain(
      'No goals.\n\nMessages\nNo errors, warnings or informational messages.',
    )
  await edit(page, '#check Nat')
  await expect(page.getByText('No errors or warnings')).toBeVisible()
  await copy.click()
  await expect.poll(clipboard).toContain('Info · Line 1')
  expect(await clipboard()).not.toContain(
    'No errors, warnings or informational messages.',
  )
})

test('Trace slides its 80-step window and keeps the current range visible', async ({
  page,
  desk,
}) => {
  const source = readFileSync('tests/examples/14-Window.lean', 'utf8').replace(
    /\r/g,
    '',
  )
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], {
    origin: new URL(desk.url).origin,
  })
  await page.evaluate((text) => navigator.clipboard.writeText(text), source)
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Control+v')
  await expect.poll(() => readFileSync(desk.file, 'utf8')).toBe(source)
  await page.keyboard.press('Control+f')
  await page.keyboard.insertText(':= by')
  await expect(page.locator('.matchesCount')).toContainText('of 1')
  await page.keyboard.press('Escape')
  await page.keyboard.press('End')
  await page.getByRole('button', { name: 'Trace', exact: true }).click()
  const steps = page
    .getByRole('list', { name: 'Proof steps' })
    .getByRole('button')
  const range = page.locator('.traceRange')
  await expect(steps).toHaveCount(80)
  await expect(range).toContainText('Step 1 of 84')
  await expect(range).toContainText('Showing 1–80')
  await steps.last().click()
  await expect(range).toContainText('Step 80 of 84')
  await expect(range).toContainText('Showing 5–84')
  await expect(range).toBeInViewport()
  await expect(steps).toHaveCount(80)
  await expect(steps.nth(75)).toHaveAttribute('aria-current', 'step')
})

test('drafts are immediate and each edit resets the disk save timer', async ({
  page,
  desk,
}) => {
  const synced = page.waitForRequest('**/api/sync')
  const saved = page.waitForRequest('**/api/save')
  await page.keyboard.press('Control+a')
  await page.keyboard.insertText('-- first')
  await synced
  const lastEdit = await page.evaluate(() => performance.now())
  await page.keyboard.insertText(' edit')
  const drafts = await page.evaluate(() =>
    Object.keys(localStorage)
      .filter((k) => k.startsWith('desk.draft.'))
      .map((k) => JSON.parse(localStorage.getItem(k)!).text),
  )
  expect(drafts).toContain('-- first edit')
  expect(readFileSync(desk.file, 'utf8')).toBe(original)
  expect((await saved).postDataJSON()).toMatchObject({
    kind: 'auto',
    text: '-- first edit',
  })
  await expect(page.getByText('Saved', { exact: true })).toBeVisible()
  expect(readFileSync(desk.file, 'utf8')).toBe('-- first edit')
  // Check the lower bound only. Slow machines can legitimately save later.
  const sent = await page.evaluate(
    () =>
      performance.getEntriesByName(new URL('/api/save', location.href).href)[0]
        .startTime,
  )
  expect(sent - lastEdit).toBeGreaterThanOrEqual(1490)
})

test('line comments work when slash uses a non-US keyboard key', async ({
  page,
  desk,
}) => {
  const code = page.locator('.view-line')
  const line = async () =>
    (await code.nth(6).textContent())?.replaceAll('\u00a0', ' ')
  const keyboard = await page.context().newCDPSession(page)
  // The Brazilian ABNT2 layout can report slash on IntlRo, with a
  // different virtual key from the US Slash key. Other layouts require Shift.
  for (const [physical, virtual, modifiers] of [
    ['IntlRo', 193, 2],
    ['Digit7', 55, 10],
  ] as const) {
    const press = async () => {
      const event = {
        key: '/',
        code: physical,
        windowsVirtualKeyCode: virtual,
        modifiers,
      }
      await keyboard.send('Input.dispatchKeyEvent', {
        type: 'rawKeyDown',
        ...event,
      })
      await keyboard.send('Input.dispatchKeyEvent', { type: 'keyUp', ...event })
    }
    await press()
    await expect.poll(line, { timeout: 2000 }).toBe('  -- rw [h₁]')
    await press()
    await expect.poll(line, { timeout: 2000 }).toBe('  rw [h₁]')
  }
  await keyboard.detach()
  // The built-in letter-key chords remain available as a fallback.
  await page.keyboard.press('Control+k')
  await page.keyboard.press('Control+c')
  await expect.poll(line).toBe('  -- rw [h₁]')
  await page.keyboard.press('Control+k')
  await page.keyboard.press('Control+u')
  await expect.poll(line).toBe('  rw [h₁]')
  await page.keyboard.press('Control+s')
  await expect(page.getByText('Saved', { exact: true })).toBeVisible()
  expect(readFileSync(desk.file, 'utf8')).toBe(original)
})

test('Unicode input preserves literal escapes while comments and Lean code expand', async ({
  page,
  desk,
}) => {
  const replaceAndSave = async (
    start: string,
    keys: string,
    finish: string,
    expected: string,
  ) => {
    await edit(page, start)
    await page.keyboard.type(keys)
    await page.keyboard.press(finish)
    await page.keyboard.press('Control+s')
    await expect
      .poll(() => readFileSync(desk.file, 'utf8'), { timeout: 5000 })
      .toBe(expected)
  }
  await replaceAndSave('#eval "a', '\\t', 'Space', '#eval "a\\t ')
  await replaceAndSave("#check '", '\\r', 'Space', "#check '\\r ")
  await replaceAndSave('-- "', '\\r', 'Space', '-- "→ ')
  await replaceAndSave('example : Nat ', '\\r', 'Tab', 'example : Nat →')
})

test('case names label goals while plain text preserves the original branches', async ({
  page,
  desk,
}) => {
  const source = readFileSync(
    'tests/examples/12-Induction.lean',
    'utf8',
  ).replace(/\r/g, '')
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], {
    origin: new URL(desk.url).origin,
  })
  await page.evaluate((text) => navigator.clipboard.writeText(text), source)
  await page.keyboard.press('Control+a')
  await page.keyboard.press('Control+v')
  await page.keyboard.press('Control+f')
  await page.keyboard.insertText('induction n')
  await expect(page.locator('.matchesCount')).toContainText('of 1')
  await page.keyboard.press('Escape')
  await page.keyboard.press('End')
  const state = page.locator('.viewer .state')
  await expect(state.locator('.goal .branch')).toHaveText([
    'case zero',
    'case succ',
  ])
  await expect(state.locator('.ctx').filter({ hasText: /case / })).toHaveCount(
    0,
  )
  await expect(state.locator('.ctx')).toContainText(' : Nat')
  await page.getByRole('button', { name: 'Plain text' }).click()
  await expect(state.locator('pre')).toContainText('case zero')
  await expect(state.locator('pre')).toContainText('case succ')
  await page.getByRole('button', { name: 'Plain text' }).click()
  await page.getByRole('button', { name: 'Trace', exact: true }).click()
  await expect(state.locator('[aria-current=step]')).toContainText('case succ')
  await state.locator('summary').click()
  await expect(state.locator('details .ctx')).toContainText(' : Nat')
  await expect(state.locator('details .ctx')).not.toContainText('case succ')
  await expect(state.locator('details .branch')).toHaveText('case succ')
  await expect.poll(() => readFileSync(desk.file, 'utf8')).toBe(source)
})

test('the environment picker preserves the editor and does not rewrite the worksheet', async ({
  page,
  desk,
}) => {
  const picker = page.getByRole('combobox', { name: 'Lean environment' })
  await expect(picker).toHaveValue('core')
  const ready =
    (await picker.locator('option[value=mathlib]').textContent()) === 'Mathlib'
  await picker.selectOption('mathlib')
  if (!ready) {
    const dialog = page.getByRole('dialog', { name: /Mathlib/ })
    await expect(dialog).toContainText(/npm(\.cmd)? run mathlib/)
    await dialog.getByRole('button', { name: 'Close' }).click()
    await expect(picker).toHaveValue('core')
  } else {
    await expect(picker).toHaveValue('mathlib')
    await expect(page.getByText('No errors or warnings')).toBeVisible()
    await page.reload()
    await expect(picker).toHaveValue('mathlib')
    await exampleGoal(page)
    const math =
      "module\nimport Mathlib.Data.Set.Image\nexample (f : Nat → Nat) : f '' Set.univ = Set.range f := by\n  exact Set.image_univ"
    await page
      .context()
      .grantPermissions(['clipboard-read', 'clipboard-write'], {
        origin: desk.url,
      })
    await page.evaluate((text) => navigator.clipboard.writeText(text), math)
    await page.getByRole('textbox', { name: 'Lean worksheet' }).focus()
    await page.keyboard.press('Control+a')
    await page.keyboard.press('Control+v')
    await expect(page.getByText('No goals at this position')).toBeVisible()
    await page.getByRole('button', { name: 'Trace', exact: true }).click()
    const steps = page
      .getByRole('list', { name: 'Proof steps' })
      .getByRole('button')
    await expect(steps).toHaveCount(2)
    await expect(steps.last()).toContainText('exact Set.image_univ')
    await page.keyboard.press('Control+s')
    await expect.poll(() => readFileSync(desk.file, 'utf8')).toBe(math)
    await picker.selectOption('core')
    await expect(
      page.getByText(/Select Mathlib in the editor footer/),
    ).toBeVisible()
    expect(readFileSync(desk.file, 'utf8')).toBe(math)
    await page.getByRole('textbox', { name: 'Lean worksheet' }).focus()
    await page.keyboard.press('Control+z')
    await page.keyboard.press('Control+s')
    await expect.poll(() => readFileSync(desk.file, 'utf8')).toBe(original)
    await expect(page.getByText('No errors or warnings')).toBeVisible()
  }
  expect(readFileSync(desk.file, 'utf8')).toBe(original)
})

test('Folio focus, layout, keyboard priority and appearance preserve the editor', async ({
  page,
  desk,
}) => {
  const button = (name: string) =>
    page.getByRole('button', { name, exact: true })
  const focus = button('Focus mode')
  const editor = page.getByRole('textbox', { name: 'Lean worksheet' })
  const divider = page.getByRole('separator', { name: 'Editor width' })
  await divider.focus()
  await page.keyboard.press('ArrowRight')
  await expect(divider).toHaveAttribute('aria-valuenow', '59')
  await focus.click()
  await expect(focus).toHaveAttribute('aria-pressed', 'true')
  await expect(
    page.locator('.documents').getByRole('button', { name: 'History' }),
  ).toBeVisible()
  await button('Keyboard shortcuts').click()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(focus).toHaveAttribute('aria-pressed', 'true')
  await editor.focus()
  await page.keyboard.press('Control+f')
  await expect(page.locator('#code .find-widget')).toHaveClass(/visible/)
  await page.keyboard.press('Escape')
  await expect(focus).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Escape')
  await expect(focus).toHaveAttribute('aria-pressed', 'false')
  await page.locator('.proof summary').first().click()
  await expect(page.locator('.proof .ctx').first()).toBeHidden()
  await page.locator('.messages summary').click()
  await expect(page.getByText('No errors or warnings')).toBeHidden()
  await edit(page, 'changed')
  await button('Settings').click()
  await button('Sienna').click()
  await button('System').click()
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect(page.locator('html')).toHaveClass('dark')
  await page.getByRole('switch', { name: 'Mathematical ornament' }).click()
  await button('Increase editor size').click()
  await button('Playground').click()
  await expect(page.locator('.workspace .wave')).toHaveCount(0)
  await expect(page.locator('#code .view-lines')).toContainText('changed')
  await editor.focus()
  await page.keyboard.press('Control+z')
  await expect(page.locator('#code .view-lines')).toContainText('map_chain')
  await page.keyboard.press('Control+s')
  await expect(page.getByText('Saved', { exact: true })).toBeVisible()
  expect(readFileSync(desk.file, 'utf8')).toBe(original)
  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-palette', 'Sienna')
  await expect(divider).toHaveAttribute('aria-valuenow', '59')
  await button('Settings').click()
  await expect(page.getByText('17 px')).toBeVisible()
  await page.reload()
  await expect(button('Appearance')).toHaveAttribute('aria-pressed', 'true')
  await button('Shortcuts').click()
  await page.reload()
  await expect(button('Shortcuts')).toHaveAttribute('aria-pressed', 'true')
  await button('Appearance').click()
  await button('Reset').click()
  await expect(page.locator('html')).toHaveAttribute('data-palette', 'Jade')
  await page.keyboard.press('Escape')
  await expect(page.locator('.workspace .wave')).toBeVisible()
})

test('Folio fits narrow screens and stacks panes without hiding actions', async ({
  page,
  desk,
}) => {
  expect(desk.file).toBeTruthy()
  for (const width of [320, 390, 640, 641, 768, 851, 1024, 1366]) {
    await page.setViewportSize({ width, height: 844 })
    const fits = async () =>
      page.evaluate(
        () =>
          [
            document.documentElement,
            ...document.querySelectorAll(
              '.playPage,.rail,header,.documents,.viewer .bar,.settings',
            ),
          ].every((el) => el.scrollWidth <= el.clientWidth + 1) &&
          document
            .querySelector('header nav [aria-current]')!
            .getBoundingClientRect().bottom ===
            document.querySelector('header')!.getBoundingClientRect().bottom,
      )
    await expect.poll(fits).toBe(true)
    const stacked = await page.evaluate(
      () =>
        document.querySelector('.viewer')!.getBoundingClientRect().top >=
        document.querySelector('.editor')!.getBoundingClientRect().bottom,
    )
    expect(stacked).toBe(width <= 850)
    await page.getByRole('button', { name: 'Focus mode' }).click()
    await expect(page.getByRole('button', { name: 'Download' })).toBeVisible()
    await expect.poll(fits).toBe(true)
    await page.keyboard.press('Escape')
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await expect.poll(fits).toBe(true)
    await page.keyboard.press('Escape')
  }
})

async function exampleGoal(page: Page) {
  const editor = page.getByRole('textbox', { name: 'Lean worksheet' })
  await editor.focus()
  await page.keyboard.press('Control+Home')
  for (let line = 0; line < 6; line++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('End')
  await expect(page.getByText('Current goal')).toBeVisible()
}

test('identifier color ignores spelling and capitalization', async ({
  page,
  desk,
}) => {
  expect(desk.file).toBeTruthy()
  await edit(page, "g h h₁ Y Z α h' my_name -- comment")
  const line = page.locator('.view-line').first()
  await expect(line).toContainText('my_name')
  const colors = await line
    .locator('span')
    .evaluateAll((spans) =>
      spans
        .filter((s) => !s.children.length && s.textContent?.trim())
        .map((s) => getComputedStyle(s).color),
    )
  expect(new Set(colors.slice(0, -1)).size).toBe(1)
  expect(colors.at(-1)).not.toBe(colors[0])
})
