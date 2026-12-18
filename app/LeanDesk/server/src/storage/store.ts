import type { Revision, SaveKind } from '@leandesk/shared'

type Read<T> = T | Promise<T>

// The HTTP layer uses only document operations. Paths and the Lean project
// are resolved by the server at startup, outside the storage contract.
export interface WorksheetStore {
  readonly id: string
  readonly storage?: 'file' | 'postgres' | 'temporary'
  digest?(): Read<string>
  load(): Read<{ text: string; digest: string }>
  save(base: string, text: string, kind?: SaveKind): Promise<string>
  history(): Read<Revision[]>
  revision(name: string): Read<string>
}
