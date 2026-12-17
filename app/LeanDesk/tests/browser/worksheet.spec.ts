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
  await expect.poll(() => readFileSync(desk.file, 'utf8')).toBe(original)
  writeFileSync(desk.file, '-- external')
  await expect(page.getByText('Saving paused')).toBeVisible()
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
  await page.unroute('**/api/save')
  await page.getByRole('button', { name: 'Restore copy' }).click()
  await expect.poll(() => readFileSync(desk.file, 'utf8')).toBe(source)
})
