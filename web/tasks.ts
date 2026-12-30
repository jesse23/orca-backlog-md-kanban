// The JSON of the backlog command, in the shape Backlog.md's components draw.
import type { Task } from "@backlog/types";
import type { BrowserTaskDetail } from "@backlog/web/lib/api";
import type { Card, TaskView } from "../src/protocol";

export function toTask(card: Card): Task {
	const { criteria, openQuestions = 0 } = card;
	return {
		id: card.id,
		title: card.title,
		status: card.status,
		type: card.type,
		priority: card.priority,
		assignee: card.assignees ?? [],
		labels: card.labels ?? [],
		milestone: card.milestone,
		parentTaskId: card.parentTaskId,
		dependencies: card.dependencies ?? [],
		ordinal: card.ordinal,
		createdDate: card.createdAt ?? "",
		updatedDate: card.updatedAt,
		dueDate: card.dueDate,
		isReady: card.isReady,
		isBlocked: card.isBlocked,
		rowSummary: {
			// The list does not say how many comments a task has, nor whether its Definition of Done is open. The command
			// itself refuses to finish a task with open checks, and the client then asks.
			commentCount: 0,
			hasUncheckedItems: false,
			acceptance: criteria ?? null,
			openQuestion: openQuestions
				? { question: { index: 0, createdDate: "", body: "" }, more: openQuestions - 1 }
				: undefined,
		},
	} as Task;
}

type Entry = { index: number; body: string; createdAt: string | null; author: string | null };
const toEntry = ({ createdAt, author, ...entry }: Entry) => ({ ...entry, createdDate: createdAt ?? "", author: author ?? undefined });

/** Turns the nulls of the JSON into the absent fields of a task. */
export function toDetail(view: TaskView): BrowserTaskDetail {
	const known = Object.fromEntries(Object.entries(view).filter(([, value]) => value !== null)) as Record<string, any>;
	const { assignees, createdAt, updatedAt, acceptanceCriteria, definitionOfDone, comments, questions, subtasks, path, archived, workflowHistory, ...same } = known;
	return {
		...same,
		assignee: assignees ?? [],
		createdDate: createdAt ?? "",
		updatedDate: updatedAt,
		filePath: path,
		source: archived ? "archived" : undefined,
		acceptanceCriteriaItems: acceptanceCriteria ?? [],
		definitionOfDoneItems: definitionOfDone ?? [],
		comments: (comments ?? []).map(toEntry),
		questions: (questions ?? []).map((question: Entry & { answers: Entry[] }) => ({ ...toEntry(question), answers: question.answers.map(toEntry) })),
		subtasks: (subtasks ?? []).map((task: { id: string }) => task.id),
		subtaskSummaries: subtasks ?? [],
	} as unknown as BrowserTaskDetail;
}
