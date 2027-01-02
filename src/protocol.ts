// The contract between the board page, in the side panel or on the full page, and the worker. Everything here is plain JSON.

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
  /** One of the listed folders, as a full path. */
  folder: string
  /** The key `backlog --project` takes, or null for a folder that is a single project. */
  project: string | null
}

/** Whether `board` is one that was asked for: what `asked` leaves out may be any. */
export const isAt = (asked: Partial<Where>, board: Where) =>
  (asked.folder === undefined || asked.folder === board.folder) && (asked.project === undefined || asked.project === board.project)

/** `place` is the end of its path, and only there when another project has the same name. */
export type Project = { folder: string; id: string | null; name: string; openTasks: number; place?: string }

/** A folder, or only `project` of it, that could not be read. `message` names it, for the person. */
export type Problem = { folder: string; project?: string | null; message: string }

/** A folder of the list: as the person wrote it, and as a full path. */
export type ListedFolder = { set: string; folder: string }

export type BoardConfig = {
  projectName: string
  taskPrefix: string
  statuses: string[]
  priorities: string[]
  types: string[]
  dateFormat: string
  hideEmptyColumns: boolean
}

export type Board = Where & { folders: ListedFolder[]; projects: Project[]; problems: Problem[]; config: BoardConfig; cards: Card[] }

/** Why there is no board, or why a change was refused. `message` is for the person. */
export type Failure = {
  ok: false
  code: 'no-folder' | 'bad-folder' | 'no-backlog' | 'old-backlog' | 'incomplete' | 'not-found' | 'failed'
  message: string
  /** The listed folders, when there is no board to show. */
  folders?: ListedFolder[]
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
  /**
   * The columns and cards of one project. A folder without `project` stands for its first one with open tasks; if nothing is
   * there, the first one of all shows. Also keeps every folder watched.
   */
  'board.load': { input: Partial<Where>; output: Answer<{ board: Board }> }
  /** Puts a folder on the list, if it holds a board. Answers what to load to see it. */
  'folder.add': { input: { folder: string }; output: Answer<{ where: Partial<Where> }> }
  /** Takes a folder, by its full path, off the list. Touches no file. */
  'folder.remove': { input: { folder: string }; output: Answer<{ folders: ListedFolder[] }> }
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
