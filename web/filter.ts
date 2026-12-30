// The board's filter, without its looks: which cards it keeps, what it can offer, and where a card dropped among the kept
// ones belongs in the whole column.
import { matchesLabelFilter } from "../vendor/backlog/src/utils/label-filter";

/** Labels and priorities keep a card that has any of them; the three parts narrow each other. */
export type BoardFilter = { text: string; labels: string[]; priorities: string[] };
export const NO_FILTER: BoardFilter = { text: "", labels: [], priorities: [] };

interface Filterable {
	id: string;
	title: string;
	labels: string[];
	priority?: string;
}

const lower = (value: string) => value.trim().toLowerCase();

/** A filter from the saved view, whatever is in there. */
export function readFilter(saved: unknown): BoardFilter {
	const { text, labels, priorities } = (saved ?? {}) as Partial<Record<keyof BoardFilter, unknown>>;
	const list = (value: unknown) => (Array.isArray(value) ? value.filter((item) => typeof item === "string") : []);
	return { text: typeof text === "string" ? text : "", labels: list(labels), priorities: list(priorities) };
}

/** How many things narrow the board: the text counts once, each label and priority by itself. */
export const countFilters = ({ text, labels, priorities }: BoardFilter): number =>
	(text.trim() ? 1 : 0) + labels.length + priorities.length;

export function applyFilter<T extends Filterable>(tasks: T[], filter: BoardFilter): T[] {
	if (!countFilters(filter)) return tasks;
	const words = lower(filter.text).split(/\s+/).filter(Boolean);
	const priorities = new Set(filter.priorities.map(lower));
	return tasks.filter((task) => {
		const text = `${task.id} ${task.title}`.toLowerCase();
		return (
			words.every((word) => text.includes(word)) &&
			matchesLabelFilter(task.labels, filter.labels) &&
			(!priorities.size || priorities.has(lower(task.priority ?? "")))
		);
	});
}

export type FilterChoice = { value: string; count: number };

/** What the cards of a project can be filtered by: labels, the most used first, and priorities in their configured order. */
export function filterChoices(tasks: Filterable[], priorityOrder: string[] = []): { labels: FilterChoice[]; priorities: FilterChoice[] } {
	const count = (values: string[]) => {
		const found = new Map<string, FilterChoice>();
		for (const value of values) {
			const known = found.get(lower(value));
			if (known) known.count++;
			else if (lower(value)) found.set(lower(value), { value, count: 1 });
		}
		return [...found.values()];
	};
	const order = priorityOrder.map(lower);
	const place = ({ value }: FilterChoice) => (order.indexOf(lower(value)) + order.length + 1) % (order.length + 1);
	return {
		labels: count(tasks.flatMap((task) => task.labels)).sort((a, b) => b.count - a.count || a.value.localeCompare(b.value)),
		// The list names a priority in small letters; the configuration has its spelling.
		priorities: count(tasks.flatMap((task) => task.priority ?? []))
			.sort((a, b) => place(a) - place(b))
			.map((choice) => ({ ...choice, value: priorityOrder[order.indexOf(lower(choice.value))] ?? choice.value })),
	};
}

export const has = (values: string[], value: string): boolean => values.some((item) => lower(item) === lower(value));
export const toggle = (values: string[], value: string): string[] =>
	has(values, value) ? values.filter((item) => lower(item) !== lower(value)) : [...values, value];

/** The filter for another project: without the labels and priorities that no card has there. */
export function fitFilter(filter: BoardFilter, tasks: Filterable[]): BoardFilter {
	const { labels, priorities } = filterChoices(tasks);
	const known = (values: string[], choices: FilterChoice[]) => values.filter((value) => has(choices.map((choice) => choice.value), value));
	const fitted = { ...filter, labels: known(filter.labels, labels), priorities: known(filter.priorities, priorities) };
	return countFilters(fitted) === countFilters(filter) ? filter : fitted;
}

/**
 * The order of a whole column after a change among its shown cards, so that hidden cards keep their places. `column` is the
 * order before, `shown` the shown cards after it, `moved` the card that was dropped.
 */
export function wholeOrder(column: string[], shown: string[], moved: string): string[] {
	const rest = column.filter((id) => id !== moved);
	const others = shown.filter((id) => id !== moved);
	const kept = rest.filter((id) => others.includes(id));
	if (others.every((id, index) => id === kept[index])) {
		// One card moved: it goes right after the shown card above it, else right before the one below it.
		const index = shown.indexOf(moved);
		const above = rest.indexOf(shown[index - 1] as string);
		const below = rest.indexOf(shown[index + 1] as string);
		const place = above >= 0 ? above + 1 : below >= 0 ? below : rest.length;
		return [...rest.slice(0, place), moved, ...rest.slice(place)];
	}
	// The shown cards were sorted: they share out the places they had.
	const next = shown[Symbol.iterator]();
	return column.map((id) => (shown.includes(id) ? (next.next().value as string) : id));
}
