// Answers the board, in the side panel or a tab, by running the backlog command. No server and no port.
import { mkdir, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'
import type { OrcaWorkerApi } from 'orca/worker'
import { BoardError, editTask, findBacklog, listCards, listProjects, readConfig, viewTask, type Edit } from './cli'
import { moveEdits, reorderEdits } from './order'
import type { Answer, Board, Card, MoveFailure } from './protocol'
import { Watches } from './watch'

/** Orca opens a tab only for a file, so the board hangs on this one. It stays empty and out of Git. */
export const TAB_FOLDER = '.backlog-md-kanban'
export const TAB_FILE = 'Backlog.md Kanban'
const IGNORE = '# The file the Backlog.md Kanban plugin of Orca opens its tab on. Safe to delete.\n*\n'

let watches: Watches | undefined

const createOnce = (path: string, text: string) =>
  writeFile(path, text, { flag: 'wx' }).catch((error) => {
    if (error.code !== 'EEXIST') throw error
  })

export default function activate(orca: OrcaWorkerApi): void {
  const watching = new Watches(() => orca.panels.post('board.changed', {}))
  watches = watching
  let found: Promise<string> | undefined
  const backlog = () => {
    found ??= findBacklog()
    // Not found is not kept, so installing it helps at the next try.
    found.catch(() => (found = undefined))
    return found
  }

  async function boardFolder(set?: string): Promise<string> {
    set ??= String((await orca.settings.get('folder')) ?? '').trim()
    if (!set) throw new BoardError('no-folder', 'Set "Board folder" of the Backlog.md Kanban plugin in Orca\'s Settings, under Plugins.')
    const folder = set.replace(/^~(?=$|[\\/])/, homedir())
    if (!isAbsolute(folder)) throw new BoardError('bad-folder', `The board folder must be a full path or start with ~/, and is ${set}.`)
    if (!(await stat(folder).then((entry) => entry.isDirectory(), () => false))) {
      throw new BoardError('bad-folder', `The board folder ${set} does not exist.`)
    }
    return folder
  }

  // Changes run one after the other, so a second drop sees the order the first one left.
  let last: Promise<unknown> = Promise.resolve()
  function inTurn<T>(change: () => Promise<T>): Promise<T> {
    const turn = last.then(change, change)
    last = turn.catch(() => undefined)
    return turn
  }

  async function answer<T extends object>(work: () => Promise<T>): Promise<Answer<T>> {
    try {
      return { ok: true, ...(await work()) }
    } catch (error) {
      if (error instanceof BoardError) return { ok: false, code: error.code, message: error.message }
      orca.log(error instanceof Error ? (error.stack ?? error.message) : String(error))
      return { ok: false, code: 'failed', message: error instanceof Error ? error.message : String(error) }
    }
  }

  async function load(asked: string | null | undefined): Promise<Board> {
    // One after the other: without the command, a folder is no help yet.
    const command = await backlog()
    const folder = await boardFolder()
    const projects = await listProjects(command, folder)
    const own = projects.find((item) => item.id === asked) ?? projects.find((item) => item.openTasks > 0) ?? projects[0]
    const project = own?.id ?? null
    const path = own?.path ?? folder
    // Watched before it is read, so a change in between is not lost.
    await watching.keep(path).catch((error) => orca.log(`Could not watch ${path}: ${error.message}`))
    const [config, cards] = await Promise.all([readConfig(command, folder, project), listCards(command, folder, project)])
    return {
      folder,
      projects: own
        ? projects.map(({ id, name, openTasks }) => ({ id, name, openTasks }))
        : [{ id: null, name: config.projectName, openTasks: cards.length }],
      project,
      // The workspace list keeps a status name with a comma in one piece; `config list` does not.
      config: { ...config, statuses: own?.statuses.length ? own.statuses : config.statuses },
      cards
    }
  }

  const only = (cards: Card[], ids: Iterable<string>) => {
    const wanted = new Set(ids)
    return cards.filter((card) => wanted.has(card.id))
  }

  /** What the board shows after a move is read from the files again. So is whether the move is there: a success the command only claims is a failure. */
  const saved = (cards: Card[], id: string, status: string) => {
    const now = cards.find((card) => card.id === id)?.status
    if (now?.toLowerCase() !== status.trim().toLowerCase()) {
      throw new BoardError('failed', `${id} was not saved: it is ${now ? `still in ${now}` : 'no longer on the board'}.`)
    }
  }

  orca.panels.handle('board.load', (input) => answer(async () => ({ board: await load(input?.project) })))

  orca.panels.handle('board.setFolder', (input) =>
    answer(async () => {
      const set = input.folder.trim()
      const folder = await boardFolder(set)
      await readConfig(await backlog(), folder, null)
      await orca.settings.set('folder', set)
      return { folder }
    })
  )

  orca.panels.handle('task.view', ({ project, id }) =>
    answer(async () => ({ task: await viewTask(await backlog(), await boardFolder(), project, id) }))
  )

  orca.panels.handle('task.reorder', ({ project, taskId, targetStatus, orderedTaskIds, force }) =>
    answer(() =>
      inTurn(async () => {
        const [command, folder] = await Promise.all([backlog(), boardFolder()])
        const edits = reorderEdits(await listCards(command, folder, project), taskId, targetStatus, orderedTaskIds)
        for (const edit of edits) await editTask(command, folder, project, edit, force && edit.id === taskId)
        const cards = await listCards(command, folder, project)
        saved(cards, taskId, targetStatus)
        return { changed: only(cards, edits.map((edit) => edit.id)) }
      })
    )
  )

  orca.panels.handle('task.move', ({ project, taskIds, targetStatus, force }) =>
    answer(() =>
      inTurn(async () => {
        const [command, folder] = await Promise.all([backlog(), boardFolder()])
        const edits: Edit[] = moveEdits(await listCards(command, folder, project), taskIds, targetStatus)
        const failures: MoveFailure[] = []
        let incomplete = false
        for (const edit of edits) {
          try {
            await editTask(command, folder, project, edit, force)
          } catch (error) {
            if (!(error instanceof BoardError)) throw error
            incomplete ||= error.code === 'incomplete'
            failures.push({ taskId: edit.id, reason: error.message })
          }
        }
        const cards = await listCards(command, folder, project)
        const moved = taskIds.filter((id) => {
          if (failures.some((failure) => failure.taskId === id)) return false
          try {
            saved(cards, id, targetStatus)
            return true
          } catch (error) {
            failures.push({ taskId: id, reason: (error as Error).message })
            return false
          }
        })
        return { changed: only(cards, moved), failures, incomplete }
      })
    )
  )

  orca.commands.register('open', async () => {
    const context = await orca.host.call('workspace.readContext')
    const { workspaces } = await orca.host.call('workspace.list')
    const workspace = workspaces.find((item) => item.id === context?.workspaceId)
    if (!workspace) throw new Error('Open a workspace in Orca first: the board opens as a tab of it.')
    if (workspace.hostId !== null && workspace.hostId !== 'local') {
      throw new Error(`${workspace.name} is on another computer. Open a workspace of this one first.`)
    }
    const folder = join(workspace.path, TAB_FOLDER)
    await mkdir(folder, { recursive: true })
    await createOnce(join(folder, '.gitignore'), IGNORE)
    await createOnce(join(folder, TAB_FILE), '')
    await orca.host.call('editor.open', { workspaceId: workspace.id, path: `${TAB_FOLDER}/${TAB_FILE}` })
    return `The board is open in ${workspace.name}.`
  })

  orca.settings.onDidChange(() => orca.panels.post('board.changed', {}))
}

export function deactivate(): void {
  watches?.close()
}
