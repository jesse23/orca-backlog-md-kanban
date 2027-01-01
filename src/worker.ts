// Answers the board, in the side panel or a tab, by running the backlog command. No server and no port.
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { OrcaWorkerApi } from 'orca/worker'
import { BoardError, editTask, findBacklog, listCards, listProjects, readConfig, viewTask, type Edit, type WorkspaceProject } from './cli'
import { boardRoot, checkFolder, naming, placesOf, readFolders, realPath, toFolder, withoutRepeats } from './folders'
import { moveEdits, reorderEdits } from './order'
import { isAt, type Answer, type Board, type BoardConfig, type Card, type ListedFolder, type MoveFailure, type Problem, type Where } from './protocol'
import { Watches } from './watch'

/** Orca opens a tab only for a file, so the board hangs on this one. It stays empty and out of Git. */
export const TAB_FOLDER = '.backlog-md-kanban'
export const TAB_FILE = 'Backlog.md Kanban'
const IGNORE = '# The file the Backlog.md Kanban plugin of Orca opens its tab on. Safe to delete.\n*\n'

/** A project of one of the folders, and what was already read of it. */
type Found = WorkspaceProject & { folder: string; listed: ListedFolder; read?: { config: BoardConfig; cards: Card[] } }

const readProject = async (command: string, { folder, id }: Found) => {
  const [config, cards] = await Promise.all([readConfig(command, folder, id), listCards(command, folder, id)])
  return { config, cards }
}

/** The one folder of an older version may be inside a board. On a list it is the board's own folder that stands. */
async function ownFolder(listed: ListedFolder): Promise<ListedFolder> {
  const root = await boardRoot(listed.folder)
  return root === listed.folder ? listed : { set: root, folder: root }
}

/** What one or all folders hold. */
type Read = { found: Found[]; problems: Problem[] }

/** What a failed read says to the person. Trouble with the command itself is the same in every folder, so it ends the whole read. */
function reasonOf(error: unknown): string {
  if (!(error instanceof BoardError) || error.code === 'old-backlog') throw error
  return error.message
}

function queue() {
  let last: Promise<unknown> = Promise.resolve()
  return <T>(change: () => Promise<T>): Promise<T> => {
    const turn = last.then(change, change)
    last = turn.catch(() => undefined)
    return turn
  }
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

  const listedFolders = async () => readFolders(await orca.settings.get('folder'))
  /** Whether the value is still the text of an older version, whose folder may be inside a board: see ADR 6. */
  const fromOlder = async () => typeof (await orca.settings.get('folder')) === 'string'
  const keepFolders = (folders: ListedFolder[]) => orca.settings.set('folder', folders.map((item) => item.set))

  /** A folder of the list. A page may still ask for one that was taken off, and that is never touched. */
  async function boardFolder(folder: string): Promise<string> {
    const listed = (await listedFolders()).find((item) => item.folder === folder)
    if (!listed) throw new BoardError('bad-folder', `${folder} is no longer one of the board folders.`)
    await checkFolder(listed)
    return folder
  }

  // Watched before it is read, so a change in between is not lost. A folder that is not there can't be watched.
  const watchProject = (path: string) =>
    watching.keep(path).catch((error) => error.code !== 'ENOENT' && orca.log(`Could not watch ${path}: ${error.message}`))

  /** The projects of one folder. A single project is read whole, as only its cards say how many are open. */
  async function readFolder(command: string, listed: ListedFolder, mayBeInside = false): Promise<Read> {
    await checkFolder(listed)
    const { folder } = listed
    await watchProject(folder)
    const root = await boardRoot(folder)
    if (root !== folder && !mayBeInside) {
      throw new BoardError('bad-folder', `There is no Backlog.md board in ${listed.set} itself. It is inside the one of ${root}.`)
    }
    const { projects, failed } = await listProjects(command, folder)
    const problems = failed.map(({ id, name, path, message }) => ({
      folder,
      project: id,
      message: message.includes(path) ? message : `${name} in ${listed.set}: ${message}`
    }))
    await Promise.all([...projects, ...failed].map((item) => watchProject(item.path)))
    // A workspace that holds only broken projects is still none of its own.
    if (projects.length || failed.length) return { found: projects.map((item) => ({ ...item, folder, listed })), problems }
    await watchProject(root)
    const [config, cards] = await Promise.all([readConfig(command, folder, null), listCards(command, folder, null)])
    const last = config.statuses.at(-1)?.toLowerCase()
    const openTasks = cards.filter((card) => card.status.trim().toLowerCase() !== last).length
    return {
      found: [{ folder, listed, id: null, name: config.projectName, openTasks, path: root, statuses: [], read: { config, cards } }],
      problems
    }
  }

  /** Every folder, side by side. One that fails is a problem, not the end. */
  async function readAll(command: string, folders: ListedFolder[]): Promise<Read & { codes: BoardError['code'][] }> {
    const older = await fromOlder()
    const answers = await Promise.allSettled(folders.map((listed) => readFolder(command, listed, older)))
    const all: Read & { codes: BoardError['code'][] } = { found: [], problems: [], codes: [] }
    answers.forEach((result, index) => {
      const listed = folders[index] as ListedFolder
      if (result.status === 'rejected') {
        all.problems.push({ folder: listed.folder, message: naming(listed, reasonOf(result.reason)) })
        all.codes.push(result.reason.code)
        return
      }
      all.found.push(...result.value.found)
      all.problems.push(...result.value.problems)
    })
    all.found = await withoutRepeats(all.found)
    return all
  }

  // Changes run one after the other, so a second drop sees the order the first one left. So do those of the list of folders.
  const inTurn = queue()
  const inFolderTurn = queue()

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
    const folders = await listedFolders()
    if (!folders.length) throw new BoardError('no-folder', 'No board folder is chosen yet.')
    const { found, problems, codes } = await readAll(command, folders)
    const wanted = found.filter((item) => isAt(asked, { folder: item.folder, project: item.id }))
    const busy = (items: Found[]) => items.filter((item) => item.openTasks > 0)
    // If the cards of one can't be read, the next one is shown.
    const order = new Set([...busy(wanted), ...wanted, ...busy(found), ...found])
    const places = placesOf(found)
    for (const own of order) {
      try {
        const { config, cards } = own.read ?? (await readProject(command, own))
        return {
          folder: own.folder,
          project: own.id,
          folders,
          projects: found.map(({ folder, id, name, openTasks }, index) => ({ folder, id, name, openTasks, ...(places[index] ? { place: places[index] } : {}) })),
          problems,
          // The workspace list keeps a status name with a comma in one piece; `config list` does not.
          config: { ...config, statuses: own.statuses.length ? own.statuses : config.statuses },
          cards
        }
      } catch (error) {
        problems.push({ folder: own.folder, project: own.id, message: naming(own.listed, reasonOf(error)) })
      }
    }
    throw new BoardError(codes.length === 1 && problems.length === 1 ? (codes[0] as BoardError['code']) : 'bad-folder', problems.map((problem) => problem.message).join('\n'))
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
    return loaded.ok ? loaded : { ...loaded, folders: await listedFolders() }
  })

  orca.panels.handle('folder.add', (input) =>
    answer(() =>
      inFolderTurn(async () => {
        const added = toFolder(input.folder)
        if (!added.set) throw new BoardError('no-folder', 'Type a folder first.')
        const folders = await listedFolders()
        const real = await realPath(added.folder)
        for (const { folder } of folders) if (folder === added.folder || (await realPath(folder)) === real) return { where: { folder } }
        const command = await backlog()
        const { found, problems } = await readFolder(command, added)
        if (!found.length) throw new BoardError('bad-folder', problems.map((problem) => problem.message).join('\n') || `There is no Backlog.md board in ${added.set}.`)
        // One project of a workspace that is listed is there already.
        const before = await readAll(command, folders)
        const paths = await Promise.all(before.found.map((item) => realPath(item.path)))
        const known = found.length === 1 && found[0]?.id === null ? before.found[paths.indexOf(real)] : undefined
        if (known) return { where: { folder: known.folder, project: known.id } }
        await keepFolders([...((await fromOlder()) ? await Promise.all(folders.map(ownFolder)) : folders), added])
        return { where: { folder: added.folder } }
      })
    )
  )

  orca.panels.handle('folder.remove', ({ folder }) =>
    answer(() =>
      inFolderTurn(async () => {
        const folders = (await listedFolders()).filter((item) => item.folder !== folder)
        await keepFolders(folders)
        return { folders }
      })
    )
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
