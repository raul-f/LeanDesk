import type { PoolClient } from 'pg'
import {
  defaults,
  savedSettings,
  type SavedSettings,
  type SettingsData,
} from '@leandesk/shared'
import { problem } from '../problem'

// The caller locks playground_state first. This also serializes the initial
// import with takeovers and worksheet creation. Checking has its own row.
export async function readSettings(
  db: PoolClient,
  seed?: SettingsData['appearance'],
): Promise<SavedSettings> {
  if (seed)
    await db.query(
      "INSERT INTO preferences(category,settings) VALUES('application',$1) ON CONFLICT DO NOTHING",
      [{ ...defaults, appearance: seed }],
    )
  const {
    rows: [row],
  } = await db.query(
    "SELECT version, settings AS value FROM preferences WHERE category='application'",
  )
  if (!row) return { version: 0, value: defaults }
  const result = savedSettings.safeParse(row)
  if (!result.success)
    throw problem(
      409,
      'Unrecognized application settings. Check the LeanDesk version.',
    )
  return result.data
}

export async function writeSettings(
  db: PoolClient,
  { version, value }: SavedSettings,
): Promise<SavedSettings> {
  const current = await readSettings(db)
  if (current.version !== version) {
    // A retry after losing an acknowledgement must be idempotent.
    if (
      current.version === version + 1 &&
      JSON.stringify(current.value) === JSON.stringify(value)
    )
      return current
    throw problem(409, 'Settings changed. Reload to see the saved version.')
  }
  await db.query(
    `INSERT INTO preferences(category,settings) VALUES('application',$1)
     ON CONFLICT(category) DO UPDATE SET settings=excluded.settings,version=preferences.version+1`,
    [value],
  )
  return { version: version + 1, value }
}
