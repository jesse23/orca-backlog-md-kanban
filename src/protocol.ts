// The contract between the board page, in the side panel or a tab, and the worker. Everything here is plain JSON.

/** One card of the board: what `backlog task list --json` says about a task, without its empty fields. */
export type Card = {
  id: string
  title: string
  status: string
  type?: string
  priority?: string
  assignees?: string[]
  labels?: string[]
  milestone?: string
  parentTaskId?: string
  criteria?: { checked: number; total: number }
  dependencies?: string[]
  ordinal?: number
  createdAt?: string
  updatedAt?: string
  dueDate?: string
  isReady?: true
  isBlocked?: true
  openQuestions?: number
}

/** `id` is the key `backlog --project` takes, or null for a folder that is a single project. */
export type Project = { id: string | null; name: string; openTasks: number }

export type BoardConfig = {
  projectName: string
  taskPrefix: string
  statuses: string[]
  priorities: string[]
  types: string[]
  dateFormat: string
  hideEmptyColumns: boolean
}

export type Board = { folder: string; projects: Project[]; project: string | null; config: BoardConfig; cards: Card[] }

/** Why there is no board, or why a change was refused. `message` is for the person. */
export type Failure = {
  ok: false
  code: 'no-folder' | 'bad-folder' | 'no-backlog' | 'old-backlog' | 'incomplete' | 'not-found' | 'failed'
  message: string
}
export type Answer<T> = ({ ok: true } & T) | Failure

/** `backlog task view --json`, passed on as it is. */
export type TaskView = { [key: string]: unknown; id: string }

export type ReorderInput = {
  project: string | null
  taskId: string
  targetStatus: string
  orderedTaskIds: string[]
  /** Finish the task although some of its checks are open; the person said yes to that. */
  force?: boolean
}
export type MoveInput = { project: string | null; taskIds: string[]; targetStatus: string; force?: boolean }
export type MoveFailure = { taskId: string; reason: string }

export type Requests = {
  /** Opens the board tab in the focused workspace. */
  'board.open': { output: Answer<{ workspace: string }> }
  /** The columns and cards of one project; without `project`, the first one that has tasks. Also keeps the folder watched. */
  'board.load': { input: { project?: string | null }; output: Answer<{ board: Board }> }
  /** Saves the board folder in the plugin's settings, if there is a board in it. */
  'board.setFolder': { input: { folder: string }; output: Answer<{ folder: string }> }
  'task.view': { input: { project: string | null; id: string }; output: Answer<{ task: TaskView }> }
  /** One card to a place in a column. Answers the cards that changed. */
  'task.reorder': { input: ReorderInput; output: Answer<{ changed: Card[] }> }
  /** Several cards to the end of a column. */
  'task.move': { input: MoveInput; output: Answer<{ changed: Card[]; failures: MoveFailure[]; incomplete: boolean }> }
}
export type PanelEvents = {
  /** Files of the board changed: read it again. */
  'board.changed': Record<string, never>
}

declare module 'orca/host' {
  interface PluginRequests extends Requests {}
  interface PluginPanelEvents extends PanelEvents {}
}
