// What Backlog.md's components call instead of its HTTP client: each call is a request to the plugin's worker.
import type { Task } from "@backlog/types";
import type { BrowserTaskDetail, MoveTasksPayload, MoveTasksResult, ReorderTaskPayload } from "@backlog/web/lib/api";
import type { Failure, MoveFailure } from "../src/protocol";
import { toDetail, toTask } from "./tasks";
import { ApiError } from "./swaps/api";

const fail = (failure: Failure) => new ApiError(failure.message, failure.code === "not-found" ? 404 : 500, failure.code);

export class BoardClient {
	/** `confirm` asks the person whether to finish a task that still has open checks. */
	constructor(
		private readonly project: string | null,
		private readonly confirm: (reason: string) => Promise<boolean>,
		/** The order of the whole column, for one that names only the cards a filter shows. */
		private readonly wholeColumn: (status: string, shown: string[], moved: string) => string[],
	) {}

	async fetchTask(id: string): Promise<BrowserTaskDetail> {
		const answer = await orca.plugin.request("task.view", { project: this.project, id });
		if (!answer.ok) throw fail(answer);
		return toDetail(answer.task);
	}

	async reorderTask(payload: ReorderTaskPayload): Promise<{ success: boolean; task: Task; changedTasks: Task[] }> {
		const { taskId, targetStatus } = payload;
		const orderedTaskIds = this.wholeColumn(targetStatus, payload.orderedTaskIds, taskId);
		const input = { project: this.project, taskId, targetStatus, orderedTaskIds };
		const options = { timeoutMs: 110_000 };
		let answer = await orca.plugin.request("task.reorder", input, options);
		if (!answer.ok && answer.code === "incomplete") {
			// Declined: nothing changed, so there is nothing to report either.
			if (!(await this.confirm(answer.message))) return { success: false, task: {} as Task, changedTasks: [] };
			answer = await orca.plugin.request("task.reorder", { ...input, force: true }, options);
		}
		if (!answer.ok) throw fail(answer);
		const changedTasks = answer.changed.map(toTask);
		return { success: true, task: changedTasks.find((task: Task) => task.id === taskId) as Task, changedTasks };
	}

	async moveTasks({ taskIds, targetStatus }: MoveTasksPayload): Promise<MoveTasksResult> {
		const input = { project: this.project, taskIds, targetStatus };
		const options = { timeoutMs: 110_000 };
		let answer = await orca.plugin.request("task.move", input, options);
		if (!answer.ok) throw fail(answer);
		let { changed, failures } = answer;
		if (answer.incomplete && (await this.confirm(failures.map((item: MoveFailure) => `${item.taskId}: ${item.reason}`).join(" ")))) {
			const again = await orca.plugin.request(
				"task.move",
				{ ...input, taskIds: failures.map((item: MoveFailure) => item.taskId), force: true },
				options,
			);
			if (!again.ok) throw fail(again);
			changed = [...changed, ...again.changed];
			failures = again.failures;
		}
		const tasks = changed.map(toTask);
		return { success: failures.length === 0, tasks, changedTasks: tasks, failures };
	}
}
