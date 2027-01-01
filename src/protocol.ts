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

/** Which board. The folder belongs to it: two folders may have projects, and cards, of the same name. */
export type Where = {
  /** One of the setting's folders, as a full path. */
  folder: string
  /** The key `backlog --project` takes, or null for a folder that is a single project. */
  project: string | null
}

/** `place` is the end of its path, and only there when another project has the same name. */
export type Project = { folder: string; id: string | null; name: string; openTasks: number; place?: string }

/** A folder, or a project in it, that could not be read. `message` names it, for the person. */
export type Problem = { folder: string; message: string }

export type BoardConfig = {
  projectName: string
  taskPrefix: string
  statuses: string[]
  priorities: string[]
  types: string[]
  dateFormat: string
  hideEmptyColumns: boolean
}

export type Board = Where & { projects: Project[]; problems: Problem[]; config: BoardConfig; cards: Card[] }

/** Why there is no board, or why a change was refused. `message` is for the person. */
export type Failure = {
  ok: false
  code: 'no-folder' | 'bad-folder' | 'no-backlog' | 'old-backlog' | 'incomplete' | 'not-found' | 'failed'
  message: string
  /** What the setting holds, when there is no board to show: the person goes on from there. */
  setting?: string
}
export type Answer<T> = ({ ok: true } & T) | Failure

/** `backlog task view --json`, passed on as it is. */
export type TaskView = { [key: string]: unknown; id: string }

export type ReorderInput = Where & {
  taskId: string
  targetStatus: string
  orderedTaskIds: string[]
  /** Finish the task although some of its checks are open; the person said yes to that. */
  force?: boolean
}
export type MoveInput = Where & { taskIds: string[]; targetStatus: string; force?: boolean }
export type MoveFailure = { taskId: string; reason: string }

export type Requests = {
  /** The columns and cards of one project; if it is not there, those of the first one with open tasks. Also keeps every folder watched. */
  'board.load': { input: Partial<Where>; output: Answer<{ board: Board }> }
  /** Saves the board folders, one per line, in the plugin's settings, if there is a board in each. */
  'board.setFolder': { input: { folder: string }; output: Answer<{ folder: string }> }
  'task.view': { input: Where & { id: string }; output: Answer<{ task: TaskView }> }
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
