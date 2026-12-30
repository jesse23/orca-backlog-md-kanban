// The board page of the side panel and the tab: Backlog.md's page header, board and task panel, fed by the plugin's worker.
import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Task } from "@backlog/types";
import { createStatusResolver, getTerminalStatus } from "@backlog/utils/terminal-status";
import Board from "@backlog/web/components/Board";
import { TaskPageLayer } from "@backlog/web/components/Layout";
import Modal from "@backlog/web/components/Modal";
import { PageHeader } from "@backlog/web/components/PageHeader";
import TaskMotion from "@backlog/web/components/TaskMotion";
import TaskRouteNotice from "@backlog/web/components/TaskRouteNotice";
import TaskSession from "@backlog/web/components/TaskSession";
import { useOpenTask } from "@backlog/web/components/TaskLink";
import { Button, IconButton, SelectPopover } from "@backlog/web/components/ui";
import { useAddressBarLocation } from "@backlog/web/contexts/AddressBarLocationContext";
import { useI18n } from "@backlog/web/contexts/I18nContext";
import { ProjectProvider } from "@backlog/web/contexts/ProjectContext";
import { TaskIdIndexProvider } from "@backlog/web/contexts/TaskIdIndexContext";
import { APP_PAGES } from "@backlog/web/lib/app-pages";
import { readActivePanelRecord } from "@backlog/web/lib/record-panel";
import { readTaskRouteState, taskRouteOf } from "@backlog/web/lib/task-links";
import { taskMotionKey } from "@backlog/web/lib/task-motion";
import { createUnfilteredNesting } from "@backlog/web/lib/task-nesting";
import { deepEqual, reconcileById } from "@backlog/web/utils/reconcile";
import { useNavigate } from "react-router-dom";
import type { Board as BoardData, Failure } from "../src/protocol";
import { BoardClient } from "./client";
import { useColors } from "./colors";
import { BoardAccess } from "./swaps/access";
import { toTask } from "./tasks";
import { inPanel, keepView, restoreScroll, type SavedView } from "./view";

/** Also keeps the worker and its folder watch alive, and finds what a watch cannot see, such as other Git branches. */
const REFRESH_MS = 60_000;
const NO_TASKS: Task[] = [];

type BoardInfo = Omit<BoardData, "cards">;
const infoOf = ({ cards: _, ...info }: BoardData): BoardInfo => info;

/** `first` is the board that was read while the page started; it is used unless the page last showed another project. */
function useBoard(saved: string | null | undefined, first: BoardData | undefined) {
	const start = first && (saved === undefined || saved === first.project) ? first : undefined;
	const [project, setProject] = useState(saved);
	const [board, setBoard] = useState<BoardInfo | null>(() => (start ? infoOf(start) : null));
	const [tasks, setTasks] = useState<Task[]>(() => start?.cards.map(toTask) ?? NO_TASKS);
	const [failure, setFailure] = useState<Failure | null>(null);
	const [version, setVersion] = useState(0);
	const running = useRef(false);
	const again = useRef(false);
	const wanted = useRef(project);
	wanted.current = project;

	const refresh = useCallback(async () => {
		// One read at a time. What changes during a read is found by one more read after it.
		again.current = true;
		if (running.current) return;
		running.current = true;
		try {
			while (again.current) {
				again.current = false;
				const asked = wanted.current;
				const answer = await orca.plugin
					.request("board.load", asked === undefined ? {} : { project: asked })
					.catch((error: Error): Failure => ({ ok: false, code: "failed", message: error.message }));
				if (asked !== wanted.current) {
					again.current = true;
					continue;
				}
				if (!answer.ok) {
					setFailure(answer);
					continue;
				}
				const { cards } = answer.board;
				const rest = infoOf(answer.board);
				setFailure(null);
				setBoard((current) => (deepEqual(current, rest) ? current : rest));
				setTasks((current) => reconcileById(current, cards.map(toTask)));
				setVersion((value) => value + 1);
			}
		} finally {
			running.current = false;
		}
	}, []);

	useEffect(() => {
		void refresh();
		const changed = orca.plugin.on("board.changed", () => void refresh());
		const timer = setInterval(() => void refresh(), REFRESH_MS);
		return () => {
			changed.dispose();
			clearInterval(timer);
		};
	}, [refresh]);

	const choose = useCallback((next: string | null) => {
		wanted.current = next;
		setProject(next);
		setTasks(NO_TASKS);
		void refresh();
	}, [refresh]);

	/** The answer to a move. Shows it at once; the refresh that follows brings what else it changed, such as blocked tasks. */
	const applyMoved = useCallback((moved: Task[]) => {
		const byId = new Map(moved.map((task) => [task.id, task]));
		setTasks((current) => current.map((task) => byId.get(task.id) ?? task));
	}, []);

	return { board, tasks, failure, version, refresh, choose, applyMoved };
}

/** Opens the same board in a tab of the focused workspace. Only here does the plugin make a file there. */
function OpenInTab({ onRefused }: { onRefused: (reason: string | null) => void }) {
	const [busy, setBusy] = useState(false);
	const open = async () => {
		setBusy(true);
		const answer = await orca.plugin
			.request("board.open")
			.catch((error: Error): Failure => ({ ok: false, code: "failed", message: error.message }));
		onRefused(answer.ok ? null : answer.message);
		setBusy(false);
	};
	return (
		<Button variant="secondary" size="sm" disabled={busy} onClick={() => void open()}>
			Open in a tab
		</Button>
	);
}

/** Switches between Backlog.md's own colors and Orca's theme. Pressed in while the board wears Orca's. */
function ColorsButton({ onRefused }: { onRefused: (reason: string | null) => void }) {
	const { colors, choose } = useColors();
	const worn = colors === "orca";
	return (
		<IconButton
			label="Use Orca's theme"
			title={worn ? "Orca's theme is on. Click for Backlog.md's own colors." : "Use Orca's theme"}
			variant="secondary"
			size="sm"
			active={worn}
			aria-pressed={worn}
			onClick={() => void choose(worn ? "backlog" : "orca").then(() => onRefused(null), (error: Error) => onRefused(error.message))}
		>
			<svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
				<path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.9-.8 1.9-1.8 0-1.2-1-1.6-1-2.7 0-.9.7-1.5 1.6-1.5H17a4 4 0 0 0 4-4c0-4.5-4-8-9-8z" />
				<path d="M7.5 11.5h.01M10.5 7.5h.01M15 7.8h.01" />
			</svg>
		</IconButton>
	);
}

export function BoardPage({ saved, first }: { saved: SavedView; first?: BoardData }) {
	const { t } = useI18n();
	const { board, tasks, failure, version, refresh, choose, applyMoved } = useBoard(saved.project, first);
	const [question, setQuestion] = useState<{ reason: string; answer: (yes: boolean) => void } | null>(null);
	const [buttonRefused, setButtonRefused] = useState<string | null>(null);
	const project = board?.project ?? null;
	const client = useMemo(
		() => new BoardClient(project, (reason) => new Promise((resolve) => setQuestion({ reason, answer: resolve }))),
		[project],
	);
	const answer = (yes: boolean) => {
		question?.answer(yes);
		setQuestion(null);
	};
	const config = board?.config;
	const statuses = config?.statuses ?? [];
	const nesting = useMemo(() => createUnfilteredNesting(tasks), [tasks]);
	const taskStatuses = useMemo(() => {
		const resolve = createStatusResolver(config?.statuses ?? []);
		return new Map(tasks.map((task) => [taskMotionKey(task.id), resolve(task.status)]));
	}, [tasks, config]);
	const openTask = useOpenTask();
	const navigate = useNavigate();
	const location = useAddressBarLocation();
	const routeError = readTaskRouteState(location.state).taskRouteError;

	useEffect(() => {
		if (board) keepView({ project, address: location.pathname + location.search });
	}, [board, project, location]);
	const shown = Boolean(board);
	useEffect(() => (shown ? restoreScroll(saved) : undefined), [shown, saved]);

	if (failure && !board) return <NoBoard failure={failure} onRetry={refresh} />;

	const terminal = getTerminalStatus(statuses);
	const resolve = createStatusResolver(statuses);
	const done = tasks.filter((task) => resolve(task.status) === terminal).length;
	const projectConfig = config ? { projectName: config.projectName, statuses, prefixes: { task: config.taskPrefix } } : null;

	return (
		<ProjectProvider config={projectConfig as never}>
			<TaskIdIndexProvider tasks={tasks}>
				<BoardAccess client={client} canWrite>
					<main tabIndex={-1} className="relative flex h-full min-w-0 flex-col outline-none">
						<div inert={Boolean(taskRouteOf(location))} className="flex min-h-0 flex-1 flex-col">
							<div className="absolute right-2 top-3 z-10 flex items-center gap-1.5 lg:right-5">
								<ColorsButton onRefused={setButtonRefused} />
								{inPanel && <OpenInTab onRefused={setButtonRefused} />}
							</div>
							<PageHeader
								title={t(APP_PAGES.tasks.labelKey)}
								count={board ? tasks.length : undefined}
								progress={tasks.length ? { done, total: tasks.length } : undefined}
							>
								{board && board.projects.length > 1 && (
									<SelectPopover
										label={t("common.project" as never)}
										value={project ?? ""}
										choices={board.projects.map((item) => ({ value: item.id ?? "", label: `${item.name} (${item.openTasks})` }))}
										onChange={(id) => {
											navigate("/board", { replace: true });
											keepView({ left: 0, tops: {} });
											choose(id || null);
										}}
										showCaret
										wrapperClassName="relative w-fit"
										triggerClassName="inline-flex h-8 items-center gap-2 rounded-control border border-line bg-surface px-2.5 text-sm text-ink hover:bg-hover focus-ring"
									/>
								)}
								{(failure ?? buttonRefused) && (
									<p role="alert" className="rounded-control bg-blocked-bg px-3 py-2 text-sm text-blocked">
										{failure?.message ?? buttonRefused}
									</p>
								)}
							</PageHeader>
							<div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
								<TaskMotion statuses={taskStatuses}>
									<Board
										key={project}
										tasks={tasks}
										visibleTasks={tasks}
										nesting={nesting}
										onOpenTask={openTask}
										onRefreshData={refresh}
										onTasksUpdated={applyMoved}
										statuses={statuses}
										isLoading={!board}
										milestoneEntities={[]}
										archivedMilestones={[]}
										laneMode="none"
										availablePriorities={config?.priorities}
										hideEmptyColumns={config?.hideEmptyColumns}
										dateFormat={config?.dateFormat}
									/>
								</TaskMotion>
							</div>
						</div>
						{board && (
							<BoardAccess client={client} canWrite={false}>
								<OpenTask
									key={project}
									version={version}
									onRefresh={refresh}
									tasks={tasks}
									statuses={statuses}
									priorities={config?.priorities}
									types={config?.types}
									dateFormat={config?.dateFormat}
								/>
							</BoardAccess>
						)}
						{routeError && (
							<TaskRouteNotice message={routeError} onDismiss={() => navigate(location, { replace: true, state: null })} />
						)}
						<Modal
							isOpen={question !== null}
							onClose={() => answer(false)}
							title={t("taskDetails.confirmIncomplete")}
							maxWidthClass="max-w-md"
							footer={
								<div className="flex justify-end gap-2">
									<Button variant="secondary" onClick={() => answer(false)}>{t("common.cancel")}</Button>
									<Button variant="primary" onClick={() => answer(true)}>{t("board.move")}</Button>
								</div>
							}
						>
							<p className="text-sm text-ink-2">{question?.reason}</p>
						</Modal>
					</main>
				</BoardAccess>
			</TaskIdIndexProvider>
		</ProjectProvider>
	);
}

/** The open task, over the board. As in Backlog.md's App, a task that a task links to opens over that one. */
function OpenTask({ version, onRefresh, tasks, statuses, priorities, types, dateFormat }: {
	version: number;
	onRefresh: () => Promise<void>;
	tasks: Task[];
	statuses: string[];
	priorities?: string[];
	types?: string[];
	dateFormat?: string;
}) {
	const location = useAddressBarLocation();
	const route = taskRouteOf(location);
	const expandedFrom = readTaskRouteState(location.state).panelAddress;
	const source = (expandedFrom && taskRouteOf(expandedFrom)) ?? route;
	const panel = readActivePanelRecord(location);
	const overlay = panel?.kind === "task" && panel.overlay ? panel.id : undefined;
	const linked = expandedFrom ? route?.taskId : overlay;
	const linkedPresentation = expandedFrom ? "page" : "panel";
	const session = {
		dataVersion: version,
		onUpdated: () => {},
		onSaved: onRefresh,
		availableStatuses: statuses,
		availableTasks: tasks,
		availablePriorities: priorities,
		availableTypes: types,
		milestoneEntities: [],
		dateFormat,
	};
	return (
		<TaskPageLayer open={Boolean(source)} presentation={route?.presentation ?? "panel"}>
			{source && (
				<>
					<div className="contents" inert={Boolean(linked)}>
						<TaskSession key={source.taskId} taskId={source.taskId} presentation={source.presentation} active={!linked} {...session} />
					</div>
					<TaskPageLayer open={Boolean(linked)} presentation={linkedPresentation}>
						{linked && (
							<TaskSession key={linked} taskId={linked} presentation={linkedPresentation} sourceTaskId={source.taskId} {...session} />
						)}
					</TaskPageLayer>
				</>
			)}
		</TaskPageLayer>
	);
}

/** Before there is a board: why, and a field for its folder, the same one as in Orca's Settings. */
function NoBoard({ failure, onRetry }: { failure: Failure; onRetry: () => Promise<void> }) {
	const { t } = useI18n();
	const [folder, setFolder] = useState("");
	const [refused, setRefused] = useState<string | null>(null);
	const save = async (event: FormEvent) => {
		event.preventDefault();
		const answer = await orca.plugin.request("board.setFolder", { folder });
		setRefused(answer.ok ? null : answer.message);
		if (answer.ok) await onRetry();
	};
	const first = failure.code === "no-folder";
	return (
		<main className="flex h-full items-center justify-center p-8">
			<form onSubmit={(event) => void save(event)} className="flex w-full max-w-md flex-col gap-3">
				<p className="font-medium text-ink">{first ? "Choose a board folder" : t("tasks.failedToLoad")}</p>
				<p role="alert" className="text-sm text-ink-2 wrap-anywhere">
					{refused ?? (first ? "A Backlog.md workspace or a single project." : failure.message)}
				</p>
				<input
					aria-label="Board folder"
					value={folder}
					onChange={(event) => setFolder(event.target.value)}
					placeholder="~/board"
					className="h-9 rounded-control border border-line bg-surface px-2.5 text-sm text-ink placeholder:text-ink-3 focus-ring"
				/>
				<div className="flex gap-2">
					<Button variant="primary" disabled={!folder.trim()} type="submit">{t("common.save")}</Button>
					{!first && <Button variant="secondary" type="button" onClick={() => void onRetry()}>{t("common.retry")}</Button>}
				</div>
			</form>
		</main>
	);
}
