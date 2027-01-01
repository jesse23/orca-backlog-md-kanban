// Tells when the files of a board change, whoever changed them.
import { watch, type FSWatcher } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { join, sep } from 'node:path'

const SETTLE_MS = 150
/** An open board asks every minute. A folder nobody asked about for this long is no longer watched. */
const FORGET_MS = 150_000

/** Where a project keeps its tasks and config: `backlog`, `.backlog`, or the folder `backlog.config.yml` names. */
async function recordFolder(project: string): Promise<string> {
  const named = await readFile(join(project, 'backlog.config.yml'), 'utf8').then(
    (text) => /^backlog_directory:\s*["']?([^"'\n#]+)/m.exec(text)?.[1]?.trim(),
    () => undefined
  )
  for (const name of [named, 'backlog', '.backlog']) {
    if (name && (await stat(join(project, name)).then((found) => found.isDirectory(), () => false))) return join(project, name)
  }
  return project
}

export class Watches {
  private readonly open = new Map<string, { watcher: FSWatcher; forget: ReturnType<typeof setTimeout> }>()
  private settle: ReturnType<typeof setTimeout> | undefined

  constructor(private readonly onChange: () => void) {}

  /** Watches a project's records, or keeps watching them. */
  async keep(project: string): Promise<void> {
    const known = this.open.get(project)
    if (known) {
      known.forget.refresh()
      return
    }
    const folder = await recordFolder(project)
    if (this.open.has(project)) return
    // Without a record folder only the project folder itself is watched, never a whole repository.
    const watcher = watch(folder, { recursive: folder !== project }, () => {
      clearTimeout(this.settle)
      this.settle = setTimeout(this.onChange, SETTLE_MS)
    })
    watcher.on('error', () => this.drop(project))
    this.open.set(project, { watcher, forget: setTimeout(() => this.drop(project), FORGET_MS) })
  }

  /** Lets go of a folder that failed. If it comes back, it may be another one, which the old watch does not see. */
  leave(folder: string): void {
    for (const project of [...this.open.keys()]) if (project === folder || project.startsWith(folder + sep)) this.drop(project)
  }

  private drop(project: string): void {
    const known = this.open.get(project)
    if (!known) return
    clearTimeout(known.forget)
    known.watcher.close()
    this.open.delete(project)
  }

  close(): void {
    clearTimeout(this.settle)
    for (const project of [...this.open.keys()]) this.drop(project)
  }
}
