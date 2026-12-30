// The color of a state (a column of the board), by its place in the workflow; orca-theme.css draws it. The order of the hues
// follows Todo Kanso (see THIRD_PARTY_NOTICES.md): nothing for the first state, then blue, amber and violet, and green when done.
import type { CSSProperties } from "react";
import { createStatusResolver } from "../vendor/backlog/src/utils/terminal-status";

const BLUE = 255;
const TEAL = 200;
const AMBER = 90;
const VIOLET = 303;
const PINK = 345;
const DONE = 155;

/** The states between the first and the last, for boards with one, two, ... of them. A longer board repeats the last list. */
const BETWEEN = [[AMBER], [AMBER, VIOLET], [BLUE, AMBER, VIOLET], [BLUE, TEAL, AMBER, VIOLET], [BLUE, TEAL, AMBER, VIOLET, PINK]];

/** A hue in degrees; null for no color: the first state, where nothing has begun, and a state the board does not list. */
export function stateHue(status: string, statuses: readonly string[]): number | null {
	const place = statuses.indexOf(createStatusResolver(statuses)(status));
	const last = statuses.length - 1;
	if (place === -1) return null;
	if (place === last) return DONE;
	if (place === 0) return null;
	const hues = BETWEEN[Math.min(last - 1, BETWEEN.length) - 1] as number[];
	return hues[(place - 1) % hues.length] as number;
}

interface StateProps {
	"data-stage"?: "open" | "done";
	style?: CSSProperties;
}

/** What an element needs to take the color of a state. */
export function stateProps(status: string, statuses: readonly string[]): StateProps {
	const hue = stateHue(status, statuses);
	return hue === null ? {} : { "data-stage": hue === DONE ? "done" : "open", style: { "--state-hue": hue } as CSSProperties };
}

/** One state's share of the board; `status` is null for cards whose state the board does not list. */
export interface StatePart {
	status: string | null;
	count: number;
}

/** How many cards each state has, the last state first, so that finished work fills the progress bar from the left. */
export function stateParts(cards: readonly { status: string }[], statuses: readonly string[]): StatePart[] {
	const resolve = createStatusResolver(statuses);
	const counts = new Map<string | null, number>();
	for (const card of cards) {
		const status = resolve(card.status);
		const known = statuses.includes(status) ? status : null;
		counts.set(known, (counts.get(known) ?? 0) + 1);
	}
	return [...[...statuses].reverse(), null].flatMap((status) => {
		const count = counts.get(status);
		return count ? [{ status, count }] : [];
	});
}
