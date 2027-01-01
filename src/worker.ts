// Answers the board, in the side panel or a tab, by running the backlog command. No server and no port.
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { OrcaWorkerApi } from 'orca/worker'
import { BoardError, editTask, findBacklog, listCards, listProjects, readConfig, viewTask, type Edit, type WorkspaceProject } from './cli'
import { checkFolder, naming, placesOf, readFolders, withoutRepeats, type Folder } from './folders'
import { moveEdits, reorderEdits } from './order'
import type { Answer, Board, BoardConfig, Card, MoveFailure, Problem, Where } from './protocol'
import { Watches } from './watch'

/** Orca opens a tab only for a file, so the board hangs on this one. It stays empty and out of Git. */
export const TAB_FOLDER = '.backlog-md-kanban'
export const TAB_FILE = 'Backlog.md Kanban'
const IGNORE = '# The file the Backlog.md Kanban plugin of Orca opens its tab on. Safe to delete.\n*\n'

/** A project of one of the folders, and what was already read of it. */
type Found = WorkspaceProject & { folder: string; listed: Folder; read?: { config: BoardConfig; cards: Card[] } }

const readProject = async (command: string, { folder, id }: Found) => {
  const [config, cards] = await Promise.all([readConfig(command, folder, id), listCards(command, folder, id)])
  return { config, cards }
}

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

  const setting = async () => String((await orca.settings.get('folder')) ?? '').trim()

  /** One of the setting's folders. A page may still ask for one that was taken out, and that is never touched. */
  async function boardFolder(folder: string): Promise<string> {
    const listed = readFolders(await setting()).find((item) => item.folder === folder)
    if (!listed) throw new BoardError('bad-folder', `${folder} is no longer one of the board folders.`)
    await checkFolder(listed)
    return folder
  }

  // Watched before it is read, so a change in between is not lost.
  const watchProject = (path: string) =>
    watching.keep(path).catch((error) => orca.log(`Could not watch ${path}: ${error.message}`))

  /** The projects of one folder. A single project is read whole, as only its cards say how many are open. */
  async function readFolder(command: string, listed: Folder): Promise<Found[]> {
    await checkFolder(listed)
    const { folder } = listed
    const projects = await listProjects(command, folder)
    if (projects.length) {
      await Promise.all(projects.map((item) => watchProject(item.path)))
      return projects.map((item) => ({ ...item, folder, listed }))
    }
    await watchProject(folder)
    const [config, cards] = await Promise.all([readConfig(command, folder, null), listCards(command, folder, null)])
    const last = config.statuses.at(-1)?.toLowerCase()
    const openTasks = cards.filter((card) => card.status.trim().toLowerCase() !== last).length
    return [{ folder, listed, id: null, name: config.projectName, openTasks, path: folder, statuses: [], read: { config, cards } }]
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

  async function load(asked: Partial<Where>): Promise<Board> {
    // One after the other: without the command, a folder is no help yet.
    const command = await backlog()
    const folders = readFolders(await setting())
    if (!folders.length) throw new BoardError('no-folder', 'Set "Board folders" of the Backlog.md Kanban plugin in Orca\'s Settings, under Plugins.')
    const problems: Problem[] = []
    const errors: BoardError[] = []
    const failed = (listed: Folder, error: unknown) => {
      // Trouble with the command itself is the same in every folder.
      if (!(error instanceof BoardError) || error.code === 'old-backlog') throw error
      errors.push(error)
      problems.push({ folder: listed.folder, message: naming(listed, error.message) })
    }
    const answers = await Promise.allSettled(folders.map((listed) => readFolder(command, listed)))
    const all: Found[] = []
    answers.forEach((result, index) => {
      if (result.status === 'fulfilled') return all.push(...result.value)
      const listed = folders[index] as Folder
      watching.leave(listed.folder)
      failed(listed, result.reason)
    })
    const found = await withoutRepeats(all)
    const wanted = found.find((item) => item.id === asked.project && (asked.folder === undefined || item.folder === asked.folder))
    // If the cards of one can't be read, the next one is shown.
    const order = new Set([...(wanted ? [wanted] : []), ...found.filter((item) => item.openTasks > 0), ...found])
    const places = placesOf(found)
    for (const own of order) {
      try {
        const { config, cards } = own.read ?? (await readProject(command, own))
        return {
          folder: own.folder,
          project: own.id,
          projects: found.map(({ folder, id, name, openTasks }, index) => ({ folder, id, name, openTasks, ...(places[index] ? { place: places[index] } : {}) })),
          problems,
          // The workspace list keeps a status name with a comma in one piece; `config list` does not.
          config: { ...config, statuses: own.statuses.length ? own.statuses : config.statuses },
          cards
        }
      } catch (error) {
        failed(own.listed, error)
      }
    }
    if (errors.length === 1) throw errors[0]
    throw new BoardError('bad-folder', problems.map((problem) => problem.message).join('\n'))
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

  orca.panels.handle('board.load', async (input) => {
    const loaded = await answer(async () => ({ board: await load(input ?? {}) }))
    return loaded.ok ? loaded : { ...loaded, setting: await setting() }
  })

  orca.panels.handle('board.setFolder', (input) =>
    answer(async () => {
      const folders = readFolders(input.folder)
      if (!folders.length) throw new BoardError('no-folder', 'Type a folder first.')
      const command = await backlog()
      const answers = await Promise.allSettled(folders.map((listed) => readFolder(command, listed)))
      const refused = answers.flatMap((result, index) => (result.status === 'rejected' ? [{ listed: folders[index] as Folder, error: result.reason }] : []))
      if (refused.length === 1) throw refused[0]?.error
      if (refused.length) throw new BoardError('bad-folder', refused.map(({ listed, error }) => naming(listed, error.message)).join('\n'))
      const folder = folders.map((listed) => listed.set).join('\n')
      await orca.settings.set('folder', folder)
      return { folder }
    })
  )

  orca.panels.handle('task.view', ({ folder, project, id }) =>
    answer(async () => ({ task: await viewTask(await backlog(), await boardFolder(folder), project, id) }))
  )

  orca.panels.handle('task.reorder', ({ folder: asked, project, taskId, targetStatus, orderedTaskIds, force }) =>
    answer(() =>
      inTurn(async () => {
        const [command, folder] = await Promise.all([backlog(), boardFolder(asked)])
        const edits = reorderEdits(await listCards(command, folder, project), taskId, targetStatus, orderedTaskIds)
        for (const edit of edits) await editTask(command, folder, project, edit, force && edit.id === taskId)
        const cards = await listCards(command, folder, project)
        saved(cards, taskId, targetStatus)
        return { changed: only(cards, edits.map((edit) => edit.id)) }
      })
    )
  )

  orca.panels.handle('task.move', ({ folder: asked, project, taskIds, targetStatus, force }) =>
    answer(() =>
      inTurn(async () => {
        const [command, folder] = await Promise.all([backlog(), boardFolder(asked)])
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
