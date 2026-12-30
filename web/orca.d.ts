// The types of lib/api that Backlog.md's components use, without its HTTP client. Only for the type check.
declare module "@backlog/web/lib/api" {
	import type { Task } from "@backlog/types";
	import type { TaskDetail } from "@backlog/core/task-detail";
	export type BrowserTaskDetail = Omit<TaskDetail, "revision"> & { revision?: string };
	export interface ReorderTaskPayload { taskId: string; targetStatus: string; force?: boolean; orderedTaskIds: string[]; targetMilestone?: string | null }
	export interface MoveTasksPayload { taskIds: string[]; targetStatus: string; force?: boolean; targetMilestone?: string | null }
	export interface MoveTasksResult { success: boolean; tasks: Task[]; changedTasks: Task[]; failures: Array<{ taskId: string; reason: string }> }
}
