// Tells when the files of a board change, whoever changed them.
import { watch, type FSWatcher } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'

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

/** What lies beside the record folder and matters: the config of a project or workspace, and the record folder itself. */
const BESIDE = new Set(['backlog.config.yml', 'backlog', '.backlog'])
/** Tells a folder from another one that took its place, which an old watch does not see. */
const markOf = (folder: string) => stat(folder).then(({ ino, birthtimeMs }) => `${folder} ${ino} ${birthtimeMs}`)

type Watch = { mark: string; watchers: FSWatcher[]; forget: ReturnType<typeof setTimeout> }

export class Watches {
  private readonly open = new Map<string, Watch>()
  private settle: ReturnType<typeof setTimeout> | undefined
  private closed = false

  constructor(private readonly onChange: () => void) {}

  /** Watches a project's or workspace's files, or keeps watching them. Also a broken one's: that is how its repair shows. */
  async keep(project: string): Promise<void> {
    const folder = await recordFolder(project)
    const mark = await Promise.all([markOf(project), markOf(folder)]).then(
      (marks) => marks.join('\n'),
      (error) => {
        this.drop(project)
        throw error
      }
    )
    if (this.closed) return
    const known = this.open.get(project)
    if (known?.mark === mark) {
      known.forget.refresh()
      return
    }
    this.drop(project)
    const changed = () => {
      clearTimeout(this.settle)
      this.settle = setTimeout(this.onChange, SETTLE_MS)
    }
    const watchers: FSWatcher[] = []
    const open: Watch = { mark, watchers, forget: setTimeout(() => this.drop(project), FORGET_MS) }
    this.open.set(project, open)
    // Of the project folder only what belongs to the board counts, never a whole repository.
    watchers.push(watch(project, (_, name) => (name === null || BESIDE.has(name)) && changed()))
    if (folder !== project) watchers.push(watch(folder, { recursive: true }, changed))
    for (const watcher of watchers) watcher.on('error', () => this.open.get(project) === open && this.drop(project))
  }

  private drop(project: string): void {
    const known = this.open.get(project)
    if (!known) return
    clearTimeout(known.forget)
    for (const watcher of known.watchers) watcher.close()
    this.open.delete(project)
  }

  close(): void {
    this.closed = true
    clearTimeout(this.settle)
    for (const project of [...this.open.keys()]) this.drop(project)
  }
}
