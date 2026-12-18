// Shared by the bundled server and the standalone installer.
import { existsSync, readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

export const toolchain = 'leanprover/lean4:v4.37.0'
export const release = 'b19a33db3379b26e9dd8e640ee93c4f0548fca0a'
export const buildId =
  'v1-' + release.slice(0, 8) + '-' + process.platform + '-' + process.arch
export function environmentHome() {
  const base =
    process.platform === 'win32'
      ? process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local')
      : process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share')
  return resolve(process.env.LEANDESK_ENV_DIR || join(base, 'LeanDesk', 'env'))
}
export function pointer() {
  return join(environmentHome(), buildId + '.txt')
}
/** @param {string} root */
export function complete(root) {
  try {
    if (readFileSync(join(root, 'lean-toolchain'), 'utf8').trim() !== toolchain)
      return false
    const ml = join(root, 'lib')
    const manifest = JSON.parse(
      readFileSync(join(ml, 'lake-manifest.json'), 'utf8'),
    )
    return [
      'lakefile.toml',
      'lake-manifest.json',
      'lib/lakefile.lean',
      'lib/.lake/build/lib/lean/Mathlib.olean',
      'lib/.lake/build/lib/lean/Mathlib/Data/Set/Image.olean',
      ...manifest.packages.map(
        /** @param {{name:string,configFile:string}} p */ (p) =>
          join('lib', '.lake', 'packages', p.name, p.configFile),
      ),
    ].every((file) => statSync(join(root, file)).size > 0)
  } catch {
    return false
  }
}
export function installation() {
  try {
    if (!existsSync(pointer())) return null
    const id = readFileSync(pointer(), 'utf8').trim()
    if (!/^m-[a-f0-9]{12}$/.test(id)) return null
    const root = join(environmentHome(), id)
    if (readFileSync(join(root, 'ready'), 'utf8') === buildId && complete(root))
      return root
  } catch {
    /* Core stays usable even if an installation is damaged. */
  }
  return null
}
