// The top of the board in one row: project, title, count and progress. Backlog.md's own page header takes two.
import type { ReactNode } from "react";
import { ProjectMark, TaskPrefix } from "@backlog/web/components/ProjectMark";
import { SelectPopover } from "@backlog/web/components/ui";
import { useI18n } from "@backlog/web/contexts/I18nContext";
import { APP_PAGES } from "@backlog/web/lib/app-pages";
import type { Board, Where } from "../src/protocol";
import { type StatePart, stateProps } from "./states";

interface BoardHeaderProps {
	board: Pick<Board, "folder" | "project" | "projects" | "config"> | null;
	count: number;
	/** How many of them a filter shows; the same as `count` without one. */
	shown: number;
	filtered: boolean;
	done: number;
	/** The cards of each state, also of those that a filter hides. */
	parts: StatePart[];
	onProject: (where: Where) => void;
	/** The buttons at the end of the row. */
	action?: ReactNode;
	/** What opens over the board from the row. */
	popover?: ReactNode;
	/** The filters that are on, or what went wrong, in rows of their own below. */
	children?: ReactNode;
}

/** The progress of the board: a piece for each state, in its color and as wide as its share. */
function StateBar({ parts, statuses, className }: { parts: StatePart[]; statuses: readonly string[]; className: string }) {
	const { t } = useI18n();
	return (
		<span aria-hidden="true" className={`flex gap-px ${className}`}>
			{parts.map(({ status, count }) => {
				const { style, ...stage } = status === null ? {} : stateProps(status, statuses);
				return <i key={status ?? ""} data-state-part {...stage} title={`${status ?? t("common.none")}: ${count}`} style={{ ...style, flexGrow: count }} />;
			})}
		</span>
	);
}

export function BoardHeader({ board, count, shown, filtered, done, parts, onProject, action, popover, children }: BoardHeaderProps) {
	const { t } = useI18n();
	const project = board?.projects.find((item) => item.folder === board.folder && item.id === board.project);
	const percent = count ? Math.round((done / count) * 100) : 0;
	return (
		<header className="relative z-20 flex shrink-0 flex-col gap-1.5 border-b border-line-soft panel-gutter py-1.5">
			<div className="flex h-7 min-w-0 items-center gap-3">
				{project && (
					// The name is the only part that gives way when the panel is narrow.
					<div className="flex min-w-4 items-center gap-1.5 text-[13px] font-medium text-ink-2">
						<ProjectMark id={project.place ?? project.id ?? (board && board.projects.length > 1 ? project.name : undefined)} />
						{board && board.projects.length > 1 ? (
							<SelectPopover
								label={t("common.project" as never)}
								value={String(board.projects.indexOf(project))}
								choices={board.projects.map((item, index) => ({ value: String(index), label: `${item.name} (${item.openTasks})`, badge: item.place }))}
								onChange={(index) => {
									const chosen = board.projects[Number(index)];
									if (chosen) onProject({ folder: chosen.folder, project: chosen.id });
								}}
								title={project.place && `${project.name}, ${project.place}`}
								showCaret
								wrapperClassName="relative min-w-0"
								triggerClassName="inline-flex h-7 max-w-full items-center gap-1.5 rounded-control px-1 text-[13px] text-ink-2 hover:bg-hover focus-ring"
							>
								<span className="truncate">
									{project.name}
									{project.place && <span className="ml-1.5 font-mono text-[11px] font-normal text-ink-3">{project.place}</span>}
								</span>
							</SelectPopover>
						) : (
							<span className="truncate" title={project.name}>{project.name}</span>
						)}
						{board?.config.taskPrefix && (
							<span className="flex max-sm:hidden"><TaskPrefix prefix={board.config.taskPrefix} /></span>
						)}
					</div>
				)}
				<div className="flex shrink-0 items-baseline gap-2">
					<h1 className="text-base font-semibold leading-tight tracking-tight text-ink">{t(APP_PAGES.tasks.labelKey)}</h1>
					{board && (
						<span className="font-mono text-[13px] font-medium text-ink-3" aria-live="polite">
							{filtered ? t("common.countOfTotal", { visible: shown, total: count }) : count}
						</span>
					)}
				</div>
				<div className="ml-auto flex shrink-0 items-center gap-1.5">
					{count > 0 && (
						<div
							role="img"
							className={`flex shrink-0 items-center gap-2 font-mono text-xs text-ink-2 ${filtered || project?.place ? "max-sm:hidden" : ""}`}
							aria-label={t("common.percentCompleted", { percent, done, total: count })}
						>
							<StateBar parts={parts} statuses={board?.config.statuses ?? []} className="h-1.5 w-40 overflow-hidden rounded-[3px] max-sm:hidden" />
							<span className="font-medium text-ink max-sm:hidden">{percent}%</span>
							<span className="text-ink-3">{t("common.countOfTotal", { visible: done, total: count })}</span>
						</div>
					)}
					{action}
				</div>
			</div>
			{children}
			{/* In a narrow panel the row has no room for the bar, so it runs along the lower edge of the header. */}
			{count > 0 && (
				<StateBar parts={parts} statuses={board?.config.statuses ?? []} className="absolute inset-x-0 -bottom-px h-[3px] sm:hidden" />
			)}
			{popover}
		</header>
	);
}
