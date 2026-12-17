import { test as base, expect, type Page } from '@playwright/test'
import { execFileSync, spawn } from 'node:child_process'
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
      { stdio: ['ignore', 'pipe', 'inherit'] },
    )
    const closed = once(proc, 'close')
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('dialog', (d) => d.accept())
    try {
      const lines = createInterface({ input: proc.stdout })
      for await (const line of lines)
        if (line.includes('Keep this window')) break
      await page.goto(url)
      await expect(page.getByText('Current goal')).toBeVisible()
      await expect(page.getByText('0 errors · 0 warnings')).toBeVisible()
      await use({ file, url })
      expect(readFileSync(old, 'utf8')).toBe(original)
      expect(errors).toEqual([])
    } finally {
      await page.close().catch(() => {})
      if (proc.exitCode === null && !proc.signalCode) {
        if (process.platform === 'win32')
          execFileSync('taskkill.exe', ['/PID', String(proc.pid), '/T', '/F'])
        else proc.kill('SIGTERM')
      }
      await closed
      await rm(root, { recursive: true, force: true, maxRetries: 10 })
    }
  },
})
async function edit(page: Page, source: string) {
  await page.locator('.view-lines').click({ position: { x: 110, y: 62 } })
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
  await page.getByRole('button', { name: 'Light', exact: true }).click()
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
  const copy = rail.getByRole('button')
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
