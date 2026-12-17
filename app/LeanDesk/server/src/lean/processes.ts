import { spawn, type ChildProcess } from 'node:child_process'

// A workspace can have retiring processes after Restart Lean. Register before
// yielding so even a fast exit or a failed spawn is observed during teardown.
export class WorkspaceProcesses {
  private readonly children = new Map<ChildProcess, Promise<void>>()
  private readonly stopping = new WeakSet<ChildProcess>()

  track<T extends ChildProcess>(child: T): T {
    const closed = new Promise<void>((resolve) => {
      child.once('close', () => {
        this.children.delete(child)
        resolve()
      })
    })
    this.children.set(child, closed)
    return child
  }

  stop(child: ChildProcess | null, group = false) {
    if (!child?.pid || this.stopping.has(child)) return
    this.stopping.add(child)
    if (process.platform !== 'win32' && group) {
      // The language server has its own process group on POSIX.
      try {
        process.kill(-child.pid, 'SIGTERM')
        return
      } catch {}
    }
    const running = () => child.exitCode === null && child.signalCode === null
    if (!running()) return
    if (process.platform === 'win32') {
      // Elan may be the immediate child, with Lean using the workspace below it.
      const killer = this.track(
        spawn('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], {
          windowsHide: true,
          stdio: 'ignore',
        }),
      )
      const fallback = () => {
        if (running()) child.kill()
      }
      killer.once('error', fallback)
      killer.once('close', (code) => {
        if (code !== 0) fallback()
      })
    } else child.kill()
  }

  async drain() {
    // 'exit' can precede stream closure. Keep waiting for 'close', including
    // version probes and Windows termination helpers spawned during shutdown.
    if (!this.children.size) return
    let timer: NodeJS.Timeout | undefined
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () =>
          reject(
            new Error(
              'Timed out closing workspace processes: ' +
                Array.from(this.children.keys(), (p) => p.pid).join(', '),
            ),
          ),
        15000,
      )
    })
    try {
      while (this.children.size)
        await Promise.race([Promise.all(this.children.values()), timeout])
    } finally {
      clearTimeout(timer)
    }
  }
}
