// The only module that knows the backlog command: where it is, how to run it, and what its output means.
import { execFile } from 'node:child_process'
import { constants } from 'node:fs'
import { access, realpath } from 'node:fs/promises'
import { homedir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import type { BoardConfig, Card, Failure, Project, TaskView } from './protocol'

const TIMEOUT_MS = 20_000
const MAX_OUTPUT = 32 * 1024 * 1024
const SCHEMA = 3

/** A failure the person can read; the worker answers it as it is. */
export class BoardError extends Error {
  constructor(readonly code: Failure['code'], message: string) {
    super(message)
  }
}

/** An app started from the Dock has a short PATH, so the usual install folders are tried as well. */
const FOLDERS = [
  join(homedir(), '.bun/bin'),
  '/opt/homebrew/bin',
  '/usr/local/bin',
  join(homedir(), '.local/bin'),
  join(homedir(), '.npm-global/bin'),
  join(homedir(), '.volta/bin'),
  join(homedir(), '.nix-profile/bin'),
  '/home/linuxbrew/.linuxbrew/bin',
  ...(process.env.APPDATA ? [join(process.env.APPDATA, 'npm')] : [])
]
const NAME = process.platform === 'win32' ? 'backlog.exe' : 'backlog'
const PROGRAM = `backlog.md-${process.platform === 'win32' ? 'windows' : process.platform}-${process.arch}`
const runs = (path: string) => access(path, constants.X_OK).then(() => true, () => false)

export async function findBacklog(path = process.env.PATH ?? '', folders = FOLDERS): Promise<string> {
  for (const folder of [...path.split(delimiter), ...folders]) {
    if (!folder) continue
    const found = join(folder, NAME)
    const there = await runs(found)
    // The npm package is a Node script that starts the program of another package. Starting that directly needs no Node on
    // the PATH. Bun puts that package beside the script's, npm inside it. On Windows npm makes no backlog.exe, only its packages.
    const own = there ? dirname(await realpath(found)) : join(folder, 'node_modules', 'backlog.md')
    for (const packages of [dirname(own), join(own, 'node_modules')]) {
      const program = join(packages, PROGRAM, NAME)
      if (await runs(program)) return program
    }
    if (there) return found
  }
  throw new BoardError('no-backlog', 'The backlog command was not found. Install Backlog.md 2.1 or newer, for example with "npm install -g backlog.md", then try again.')
}

/** Runs backlog in `folder` with an argument list, never through a shell. */
export function run(command: string, folder: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const options = { cwd: folder, timeout: TIMEOUT_MS, maxBuffer: MAX_OUTPUT, env: { ...process.env, NO_COLOR: '1' } }
    execFile(command, args, options, (error, stdout, stderr) => {
      if (!error) return resolve(stdout)
      if (error.killed) return reject(new BoardError('failed', 'Backlog.md did not answer in time.'))
      const said = stderr.replace(/^No changes were applied\.$/m, '').trim()
      if (/use --force to finish anyway/.test(said)) {
        return reject(new BoardError('incomplete', said.replace(/ Check them with .*$/s, '')))
      }
      if (/No Backlog(\.md project| configuration) found/.test(said)) return reject(new BoardError('bad-folder', `There is no Backlog.md board in ${folder}.`))
      reject(new BoardError(/ not found\b/.test(said) ? 'not-found' : 'failed', said || error.message))
    })
  })
}

async function readJson(command: string, folder: string, args: string[]): Promise<any> {
  const text = await run(command, folder, [...args, '--json'])
  let answer: any
  try {
    answer = JSON.parse(text)
  } catch {
    throw new BoardError('old-backlog', 'This version of Backlog.md does not answer in JSON. Update it to 2.1 or newer.')
  }
  if (answer?.schemaVersion !== SCHEMA) {
    throw new BoardError(
      'old-backlog',
      answer?.schemaVersion > SCHEMA
        ? 'This version of Backlog.md is newer than the plugin knows. Update the plugin.'
        : 'This version of Backlog.md is too old. Update it to 2.1 or newer.'
    )
  }
  return answer
}

/** `--project=<key>`: with `=`, a key that starts with a dash is never read as an option. */
const scope = (project: string | null) => (project === null ? [] : [`--project=${project}`])

export type WorkspaceProject = Omit<Project, 'folder' | 'place'> & { path: string; statuses: string[] }

/** What a workspace holds: the projects that can be read, and for the others why not. */
export type Workspace = { projects: WorkspaceProject[]; failed: { id: string; name: string; path: string; message: string }[] }

/** The projects of a workspace, or none at all for a folder that is a single project. */
export async function listProjects(command: string, folder: string): Promise<Workspace> {
  const { projects } = await readJson(command, folder, ['workspace', 'list'])
  const total = (item: any) => Object.values<number>(item.statusCounts ?? {}).reduce((sum, count) => sum + count, 0)
  return {
    projects: projects
      // The workspace folder itself is a project too. It is only offered when it has tasks of its own.
      .filter((item: any) => !item.error && item.hasOwnRecords && (item.id !== '.' || projects.length === 1 || total(item) > 0))
      .map((item: any) => ({
        id: item.id,
        name: item.name ?? item.id,
        openTasks: item.openTasks ?? 0,
        path: item.path,
        statuses: Object.keys(item.statusCounts ?? {})
      })),
    failed: projects
      .filter((item: any) => item.error)
      .map((item: any) => ({
        id: item.id,
        name: item.name ?? item.id,
        path: item.path,
        message: /^ENOENT\b/.test(item.error) ? `The folder ${item.path} does not exist.` : String(item.error)
      }))
  }
}

/** `config list` has no JSON: lines such as `statuses: [To Do, Done]`. */
export function parseConfig(text: string): BoardConfig {
  const values = new Map([...text.matchAll(/^ {2}(\w+): (.*)$/gm)].map(([, key, value]) => [key, value.trim()]))
  const list = (key: string) => (values.get(key) ?? '').replace(/^\[|\]$/g, '').split(', ').filter(Boolean)
  return {
    projectName: values.get('projectName') ?? '',
    taskPrefix: (values.get('taskPrefix') ?? 'task').replace(/ \(read-only\)$/, ''),
    statuses: list('statuses'),
    priorities: list('priorities'),
    types: list('types'),
    dateFormat: values.get('dateFormat') ?? 'yyyy-mm-dd',
    hideEmptyColumns: values.get('hideEmptyColumns') === 'true'
  }
}

export const readConfig = async (command: string, folder: string, project: string | null): Promise<BoardConfig> =>
  parseConfig(await run(command, folder, [...scope(project), 'config', 'list']))

const some = <T>(list: T[] | undefined) => (list?.length ? list : undefined)

/** Leaves out what is empty: an answer to the board may hold 10,000 objects and 1 MiB. */
export function toCard(task: any): Card {
  const card: Card = {
    id: task.id,
    title: task.title,
    status: task.status,
    type: task.type ?? undefined,
    priority: task.priority ?? undefined,
    assignees: some(task.assignees),
    labels: some(task.labels),
    milestone: task.milestone ?? undefined,
    parentTaskId: task.parentTaskId ?? undefined,
    criteria: task.acceptanceCriteriaCount ? { checked: task.acceptanceCriteriaCompleted, total: task.acceptanceCriteriaCount } : undefined,
    dependencies: some(task.dependencies),
    ordinal: task.ordinal ?? undefined,
    createdAt: task.createdAt ?? undefined,
    updatedAt: task.updatedAt ?? undefined,
    dueDate: task.dueDate ?? undefined,
    isReady: task.isReady || undefined,
    isBlocked: task.isBlocked || undefined,
    openQuestions: task.openQuestionCount || undefined
  }
  return JSON.parse(JSON.stringify(card))
}

export async function listCards(command: string, folder: string, project: string | null): Promise<Card[]> {
  const { tasks } = await readJson(command, folder, [...scope(project), 'task', 'list'])
  // A parent project also lists the tasks of the projects below it; its own board has only its own.
  return tasks.filter((task: any) => task.project === undefined || project === null || task.project === project).map(toCard)
}

const TASK_ID = /^[\w.-]+$/
/** Task IDs come from the board tab and stand alone among the arguments, so they must not look like an option. */
function checked(id: string): string {
  if (!TASK_ID.test(id) || id.startsWith('-')) throw new BoardError('failed', `${id} is not a task ID.`)
  return id
}

export async function viewTask(command: string, folder: string, project: string | null, id: string): Promise<TaskView> {
  return (await readJson(command, folder, [...scope(project), 'task', 'view', checked(id)])).task
}

export type Edit = { id: string; status?: string; ordinal?: number }

export async function editTask(command: string, folder: string, project: string | null, edit: Edit, force = false): Promise<void> {
  const args = [...scope(project), 'task', 'edit', checked(edit.id)]
  if (edit.status !== undefined) args.push(`--status=${edit.status}`)
  if (edit.ordinal !== undefined) args.push(`--ordinal=${edit.ordinal}`)
  if (force) args.push('--force')
  await run(command, folder, args)
}
