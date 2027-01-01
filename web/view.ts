// Where the board runs, and what it shows again after Orca closed its page: the project, the open task, the
// filter and the scroll position.

import type { Where } from "../src/protocol";
import type { BoardFilter } from "./filter";

/**
 * The side panel has a page of its own, panel.html, that says so. `orca.document` does not tell them apart: it is there
 * in the panel too, but never answers.
 */
export const inPanel = document.documentElement.dataset.place === "panel";

export type SavedView = {
	/** Missing in a view that was kept before the board could have several folders. */
	folder?: string;
	project?: string | null;
	address?: string;
	left?: number;
	tops?: Record<string, number>;
	filter?: BoardFilter;
	/** Whether the filter panel is open beside the board. */
	filterOpen?: boolean;
};

/** The board a view was of, if it says. */
export const savedWhere = ({ folder, project }: SavedView): Partial<Where> | undefined => (project === undefined ? undefined : { folder, project });
/** Whether `board` is the one that was asked for. */
export const isAt = (asked: Partial<Where>, board: Where) =>
	asked.project === board.project && (asked.folder === undefined || asked.folder === board.folder);

const KEY = "panel-view";
let view: SavedView = {};

export function readView(): SavedView {
	if (!inPanel) view = (orca.document?.getViewState?.() ?? {}) as SavedView;
	else {
		try {
			view = JSON.parse(window.localStorage.getItem(KEY) ?? "{}") as SavedView;
		} catch {
			view = {};
		}
	}
	return view;
}

/** Called on every change, not after a pause: a page that Orca closes gets no notice. */
export function keepView(change: SavedView): void {
	view = { ...view, ...change };
	if (inPanel) window.localStorage.setItem(KEY, JSON.stringify(view));
	else orca.document?.setViewState?.(view);
}

const lists = () => [...document.querySelectorAll<HTMLElement>("[data-motion-group] [data-motion-list]")];
const statusOf = (list: HTMLElement) => list.closest<HTMLElement>("[data-motion-group]")?.dataset.motionGroup ?? "";
const row = () => document.querySelector<HTMLElement>("[data-motion-group]")?.parentElement;

/** Puts the columns back where they were, then keeps their scroll position from there on. */
export function restoreScroll({ left = 0, tops = {} }: SavedView): () => void {
	const columns = row();
	if (columns) columns.scrollLeft = left;
	for (const list of lists()) list.scrollTop = tops[statusOf(list)] ?? 0;
	const keep = (event: Event) => {
		const target = event.target as HTMLElement;
		if (target !== row() && !target.matches?.("[data-motion-list]")) return;
		keepView({
			left: Math.round(row()?.scrollLeft ?? 0),
			tops: Object.fromEntries(lists().filter((list) => list.scrollTop > 0).map((list) => [statusOf(list), Math.round(list.scrollTop)])),
		});
	};
	document.addEventListener("scroll", keep, true);
	return () => document.removeEventListener("scroll", keep, true);
}
