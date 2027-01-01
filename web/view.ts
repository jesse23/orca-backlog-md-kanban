// Where the board runs, and what it shows again after Orca closed its page: the project, the open task, the
// filter and the scroll position.

import type { Where } from "../src/protocol";
import { type BoardFilter, readFilter } from "./filter";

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
export const savedWhere = ({ folder, project }: SavedView): Partial<Where> | undefined =>
	project === undefined ? undefined : folder === undefined ? { project } : { folder, project };

const isAddress = (value: unknown): value is string => {
	try {
		return typeof value === "string" && value.startsWith("/") && Boolean(decodeURIComponent(value));
	} catch {
		return false;
	}
};

/**
 * A view as another version, or a damaged store, left it: what is not as it should be is left out. The view only says where
 * to go on, so nothing in it may keep the board from loading.
 */
export function parseView(kept: unknown): SavedView {
	if (typeof kept !== "object" || kept === null || Array.isArray(kept)) return {};
	const { folder, project, address, left, tops, filter, filterOpen } = kept as Record<keyof SavedView, unknown>;
	const view: SavedView = {};
	if (typeof folder === "string") view.folder = folder;
	if (typeof project === "string" || project === null) view.project = project;
	if (isAddress(address)) view.address = address;
	if (Number.isFinite(left)) view.left = left as number;
	if (typeof tops === "object" && tops !== null) {
		view.tops = Object.fromEntries(Object.entries(tops).filter(([, top]) => Number.isFinite(top)));
	}
	if (filter !== undefined) view.filter = readFilter(filter);
	if (typeof filterOpen === "boolean") view.filterOpen = filterOpen;
	return view;
}

const KEY = "panel-view";
let view: SavedView = {};

export function readView(): SavedView {
	try {
		view = parseView(inPanel ? JSON.parse(window.localStorage.getItem(KEY) ?? "{}") : orca.document?.getViewState?.());
	} catch {
		view = {};
	}
	return view;
}

/** Called on every change, not after a pause: a page that Orca closes gets no notice. */
export function keepView(change: SavedView): void {
	view = { ...view, ...change };
	if (inPanel) window.localStorage.setItem(KEY, JSON.stringify(view));
	else orca.document?.setViewState?.(view);
}

const lists = () => Array.from(document.querySelectorAll<HTMLElement>("[data-motion-group] [data-motion-list]"));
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
