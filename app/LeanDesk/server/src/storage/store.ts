import type {
  Revision,
  Output,
  SaveKind,
  Input,
  Credentials,
  Board,
  SavedSettings,
} from '@leandesk/shared'

type Read<T> = T | Promise<T>

// The HTTP layer uses only document operations. Paths and the Lean project
// are resolved by the server at startup, outside the storage contract.
export interface PlaygroundStore {
  archive(input: Input<'archive'>): Promise<Output<'archive'>>
  access(input: Input<'access'>): Promise<Board>
  preferences(input: Input<'preferences'>): Promise<SavedSettings>
  change(input: Input<'change'>): Promise<Board>
  read(id: string): Promise<{ text: string; digest: string }>
  save(input: Input<'save'>): Promise<string>
  expireLease(auth: Credentials): Promise<void>
  authorize(auth: Credentials): Promise<void>
}
export interface WorksheetStore {
  readonly playground?: PlaygroundStore
  readonly id: string
  readonly storage?: 'file' | 'postgres' | 'temporary'
  digest?(): Read<string>
  load(): Read<{ id?: string; text: string; digest: string }>
  save(base: string, text: string, kind?: SaveKind): Promise<string>
  history(): Read<Revision[]>
  revision(name: string): Read<string>
}
