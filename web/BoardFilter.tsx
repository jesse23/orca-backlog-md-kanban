// The board's filter in three pieces: a button in the header, a panel that opens from it, and one slim line that is only there
// while a filter is on. Words and controls are Backlog.md's; its filter bar takes more room than a side panel has.
import { type ReactNode, type Ref, useEffect, useRef } from "react";
import { Button } from "@backlog/web/components/ui";
import { INPUT_FIELD } from "@backlog/web/components/ui/controls";
import { CloseIcon, SearchGlyphIcon } from "@backlog/web/components/ui/icons";
import { useI18n } from "@backlog/web/contexts/I18nContext";
import { type BoardFilter, countFilters, type FilterChoice, has, NO_FILTER, toggle } from "./filter";

export const FILTER_PANEL = "board-filter";

interface FilterProps {
	filter: BoardFilter;
	onChange: (filter: BoardFilter) => void;
}

export function FilterButton({ ref, filter, open, onToggle }: { ref?: Ref<HTMLButtonElement>; filter: BoardFilter; open: boolean; onToggle: () => void }) {
	const { t } = useI18n();
	const count = countFilters(filter);
	return (
		<Button
			ref={ref}
			variant="quiet"
			size="sm"
			active={open || count > 0}
			aria-expanded={open}
			aria-controls={FILTER_PANEL}
			aria-label={count ? `${t("tasks.filter")}, ${count}${t("tasks.activeFiltersSr")}` : t("tasks.filter")}
			title={t("tasks.filter")}
			onClick={onToggle}
		>
			<svg viewBox="0 0 16 16" className="size-4" aria-hidden="true">
				<path d="M2.5 3.5h11L9.5 8.4V12l-3 1.5V8.4z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
			</svg>
			{count > 0 && <span className="font-mono">{count}</span>}
		</Button>
	);
}

function Choices({ name, choices, picked, onToggle }: { name: string; choices: FilterChoice[]; picked: string[]; onToggle: (value: string) => void }) {
	if (!choices.length) return null;
	return (
		<fieldset className="min-w-0">
			<legend className="pb-1.5 text-xs font-medium text-ink-2">{name}</legend>
			<div className="flex flex-wrap gap-1.5">
				{choices.map(({ value, count }) => {
					const on = has(picked, value);
					return (
						<button
							key={value}
							type="button"
							aria-pressed={on}
							onClick={() => onToggle(value)}
							className={`inline-flex min-h-6 max-w-full items-center gap-1.5 rounded-chip border px-2 text-xs text-ink transition-colors duration-150 focus-ring ${
								on ? "border-accent-strong bg-hover font-medium" : "border-line bg-surface hover:bg-hover"
							}`}
						>
							<span className="truncate">{value}</span>
							<span className="font-mono text-[11px] text-ink-3">{count}</span>
						</button>
					);
				})}
			</div>
		</fieldset>
	);
}

interface FilterPanelProps extends FilterProps {
	choices: { labels: FilterChoice[]; priorities: FilterChoice[] };
	/** Beside the board, where it stays open, or over it, where a click elsewhere closes it. */
	beside: boolean;
	onClose: () => void;
}

export function FilterPanel({ filter, onChange, choices, beside, onClose }: FilterPanelProps) {
	const { t } = useI18n();
	const panel = useRef<HTMLDivElement>(null);
	const input = useRef<HTMLInputElement>(null);
	useEffect(() => {
		// Not when the page opens with it: then nobody asked to type.
		if (document.activeElement?.getAttribute("aria-controls") === FILTER_PANEL) input.current?.focus({ preventScroll: true });
	}, []);
	useEffect(() => {
		if (beside) return;
		const outside = (event: PointerEvent) => {
			const target = event.target as Element;
			if (!panel.current?.contains(target) && !target.closest(`[aria-controls="${FILTER_PANEL}"]`)) onClose();
		};
		document.addEventListener("pointerdown", outside, true);
		return () => document.removeEventListener("pointerdown", outside, true);
	}, [beside, onClose]);
	return (
		<div
			ref={panel}
			id={FILTER_PANEL}
			role="group"
			aria-label={t("tasks.filter")}
			onKeyDown={(event) => {
				if (event.key !== "Escape") return;
				event.stopPropagation();
				onClose();
				document.querySelector<HTMLElement>(`[aria-controls="${FILTER_PANEL}"]`)?.focus();
			}}
			className={`flex flex-col gap-3.5 overflow-y-auto overscroll-contain ${
				beside
					? "w-60 shrink-0 border-r border-line-soft p-4"
					: "absolute top-full right-2 z-30 mt-1 max-h-[min(28rem,calc(100vh-4rem))] w-[min(20rem,calc(100vw-1rem))] rounded-control border border-line bg-surface p-3 shadow-lg"
			}`}
		>
			<div className="relative shrink-0">
				<SearchGlyphIcon className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-3" />
				<input
					ref={input}
					type="text"
					value={filter.text}
					onChange={(event) => onChange({ ...filter, text: event.target.value })}
					aria-label={t("tasks.searchTasks")}
					placeholder={t("tasks.searchTasks")}
					className={`${INPUT_FIELD} pl-8`}
				/>
			</div>
			<Choices
				name={t("common.labels")}
				choices={choices.labels}
				picked={filter.labels}
				onToggle={(value) => onChange({ ...filter, labels: toggle(filter.labels, value) })}
			/>
			<Choices
				name={t("common.priority")}
				choices={choices.priorities}
				picked={filter.priorities}
				onToggle={(value) => onChange({ ...filter, priorities: toggle(filter.priorities, value) })}
			/>
		</div>
	);
}

/** What narrows the board right now, each part with its own way out. */
export function ActiveFilters({ filter, onChange }: FilterProps) {
	const { t } = useI18n();
	if (!countFilters(filter)) return null;
	const chip = (key: string, text: string, next: BoardFilter): ReactNode => (
		<button
			key={key}
			type="button"
			title={text}
			aria-label={t("common.removeItem", { item: text })}
			onClick={() => onChange(next)}
			className="inline-flex h-5.5 max-w-40 shrink-0 items-center gap-1 rounded-chip border border-line bg-surface pr-1 pl-2 text-xs text-ink hover:bg-hover focus-ring"
		>
			<span className="truncate">{text}</span>
			<CloseIcon className="size-3 shrink-0 text-ink-3" />
		</button>
	);
	return (
		<div data-active-filters className="flex min-w-0 items-center gap-2">
			<div className="-m-1 flex min-w-0 flex-1 gap-1.5 overflow-x-auto p-1 [scrollbar-width:none]">
				{filter.text.trim() && chip("text", `“${filter.text.trim()}”`, { ...filter, text: "" })}
				{filter.labels.map((value) => chip(`label ${value}`, value, { ...filter, labels: toggle(filter.labels, value) }))}
				{filter.priorities.map((value) => chip(`priority ${value}`, value, { ...filter, priorities: toggle(filter.priorities, value) }))}
			</div>
			<ClearFilters onChange={onChange} />
		</div>
	);
}

export function ClearFilters({ onChange }: Pick<FilterProps, "onChange">) {
	const { t } = useI18n();
	return (
		<Button variant="quiet" size="sm" aria-label={t("tasks.clearFilters")} onClick={() => onChange(NO_FILTER)}>
			{t("board.clearSelection")}
		</Button>
	);
}
