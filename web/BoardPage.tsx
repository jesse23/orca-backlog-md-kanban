// The board of the side panel and the full page: Backlog.md's page header, board and task panel, fed by the plugin's worker.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Task } from "@backlog/types";
import { createTaskHierarchy } from "@backlog/utils/task-subtasks";
import { createStatusResolver, getTerminalStatus } from "@backlog/utils/terminal-status";
import Board from "@backlog/web/components/Board";
import { TaskPageLayer } from "@backlog/web/components/Layout";
import Modal from "@backlog/web/components/Modal";
import TaskMotion from "@backlog/web/components/TaskMotion";
import TaskRouteNotice from "@backlog/web/components/TaskRouteNotice";
import TaskSession from "@backlog/web/components/TaskSession";
import { useOpenTask } from "@backlog/web/components/TaskLink";
import { Button } from "@backlog/web/components/ui";
import { useAddressBarLocation } from "@backlog/web/contexts/AddressBarLocationContext";
import { useI18n } from "@backlog/web/contexts/I18nContext";
import { ProjectProvider } from "@backlog/web/contexts/ProjectContext";
import { TaskIdIndexProvider } from "@backlog/web/contexts/TaskIdIndexContext";
import { readActivePanelRecord } from "@backlog/web/lib/record-panel";
import { readTaskRouteState, taskRouteOf } from "@backlog/web/lib/task-links";
import { taskMotionKey } from "@backlog/web/lib/task-motion";
import { sortTasksForStatus } from "@backlog/web/lib/lanes";
import type { TaskNesting } from "@backlog/web/lib/task-nesting";
import { deepEqual, reconcileById } from "@backlog/web/utils/reconcile";
import { useNavigate } from "react-router-dom";
import { type Board as BoardData, type Failure, isAt, type ListedFolder, type Where } from "../src/protocol";
import { askWorker, isRefused } from "./ask";
import { ActiveFilters, ClearFilters, FilterButton, FilterPanel } from "./BoardFilter";
import { AddFolder, FolderList, FoldersButton, FoldersPanel } from "./BoardFolders";
import { BoardHeader } from "./BoardHeader";
import { BoardClient } from "./client";
import { applyFilter, type BoardFilter, countFilters, filterChoices, fitFilter, readFilter, toggle, wholeOrder } from "./filter";
import { stateParts } from "./states";
import { BoardAccess } from "./swaps/access";
import { toTask } from "./tasks";
import { keepOpenBoard } from "./keep";
import { inPanel, keepView, restoreScroll, savedWhere, type SavedView } from "./view";

/** Also keeps the worker and its folder watch alive, and finds what a watch cannot see, such as other Git branches. */
const REFRESH_MS = 60_000;
const NO_TASKS: Task[] = [];

export type BoardInfo = Omit<BoardData, "cards">;
const infoOf = ({ cards: _, ...info }: BoardData): BoardInfo => info;
/** One text for the folder and project of a board, to compare it by. */
const keyOf = ({ folder, project }: Where) => JSON.stringify([folder, project]);

/** `first` is the board that was read while the page started; it is used unless it is another one than the page last showed. */
function useBoard(saved: Partial<Where> | undefined, first: BoardData | undefined) {
	const start = first && (!saved || isAt(saved, first)) ? first : undefined;
	const [board, setBoard] = useState<BoardInfo | null>(() => (start ? infoOf(start) : null));
	const [tasks, setTasks] = useState<Task[]>(() => start?.cards.map(toTask) ?? NO_TASKS);
	const [failure, setFailure] = useState<Failure | null>(null);
	const [version, setVersion] = useState(0);
	/** Another board was picked and is not there yet. Its cards are not known, and those of the old one stay until it is. */
	const [leaving, setLeaving] = useState(false);
	const running = useRef(false);
	const again = useRef(false);
	const wanted = useRef(saved);
	/** The board on the screen, for what comes back after another one was picked. */
	const onScreen = useRef(board);

	const refresh = useCallback(async () => {
		// One read at a time. What changes during a read is found by one more read after it.
		again.current = true;
		if (running.current) return;
		running.current = true;
		try {
			while (again.current) {
				again.current = false;
				const asked = wanted.current;
				let refused = false;
				const answer = await askWorker("board.load", asked ?? {}).catch((error: Error): Failure => {
					refused = isRefused(error);
					return { ok: false, code: "failed", message: error.message };
				});
				if (asked !== wanted.current) {
					again.current = true;
					continue;
				}
				setLeaving(false);
				const old = onScreen.current;
				if (!answer.ok) {
					setFailure(answer);
					// Asking for the same again can't help, so Retry asks for the board on screen, or for any.
					if (refused) wanted.current = old ? { folder: old.folder, project: old.project } : undefined;
					// The folder of this board was taken off the list, here or in the other view.
					if (old && answer.folders && !answer.folders.some((item: ListedFolder) => item.folder === old.folder)) {
						wanted.current = undefined;
						onScreen.current = null;
						setBoard(null);
						setTasks(NO_TASKS);
					}
					continue;
				}
				const { cards } = answer.board;
				const rest = infoOf(answer.board);
				setFailure(null);
				const kept = old && asked && isAt(asked, old) ? keepOpenBoard(old, rest) : null;
				if (kept) {
					onScreen.current = kept;
					setBoard((current) => (deepEqual(current, kept) ? current : kept));
					continue;
				}
				wanted.current = { folder: rest.folder, project: rest.project };
				onScreen.current = rest;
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
		// A page that Orca kept while it was hidden may have slept through its timer.
		const seen = () => document.visibilityState === "visible" && void refresh();
		document.addEventListener("visibilitychange", seen);
		return () => {
			changed.dispose();
			clearInterval(timer);
			document.removeEventListener("visibilitychange", seen);
		};
	}, [refresh]);

	const choose = useCallback((next: Partial<Where>) => {
		wanted.current = next;
		setLeaving(true);
		void refresh();
	}, [refresh]);

	/** The answer to a move. Shows it at once; the refresh that follows brings what else it changed, such as blocked tasks. */
	const applyMoved = useCallback((from: Where, moved: Task[]) => {
		// Another board may have cards with the same IDs.
		if (!onScreen.current || !isAt(from, onScreen.current)) return;
		const byId = new Map(moved.map((task) => [task.id, task]));
		setTasks((current) => current.map((task) => byId.get(task.id) ?? task));
	}, []);

	return { board, tasks: leaving ? NO_TASKS : tasks, failure, version, refresh, choose, applyMoved };
}

const WIDE = "(min-width: 64rem)";
/** Room for the filter panel beside the board. */
function useWide() {
	const [wide, setWide] = useState(() => window.matchMedia(WIDE).matches);
	useEffect(() => {
		const query = window.matchMedia(WIDE);
		const change = () => setWide(query.matches);
		query.addEventListener("change", change);
		return () => query.removeEventListener("change", change);
	}, []);
	return wide;
}

/** The filter, kept with the view. Another project keeps what of it exists there. */
function useFilter(saved: SavedView, board: BoardInfo | null, tasks: Task[]) {
	const [filter, setState] = useState(() => readFilter(saved.filter));
	const [open, setOpenState] = useState(() => !inPanel && saved.filterOpen === true);
	const setFilter = useCallback((next: BoardFilter) => {
		setState(next);
		keepView({ filter: next });
	}, []);
	const setOpen = useCallback((next: boolean) => {
		setOpenState(next);
		keepView({ filterOpen: next });
	}, []);
	const fitted = useRef<string | undefined>(undefined);
	useEffect(() => {
		if (!board || !tasks.length || fitted.current === keyOf(board)) return;
		fitted.current = keyOf(board);
		const next = fitFilter(filter, tasks);
		if (next !== filter) setFilter(next);
	}, [board, tasks, filter, setFilter]);
	return { filter, setFilter, open, setOpen };
}

export function BoardPage({ saved, first }: { saved: SavedView; first?: BoardData }) {
	const { t } = useI18n();
	const { board, tasks, failure, version, refresh, choose, applyMoved } = useBoard(savedWhere(saved), first);
	const navigate = useNavigate();
	const [foldersOpen, setFoldersOpen] = useState(false);
	const [question, setQuestion] = useState<{ reason: string; answer: (yes: boolean) => void } | null>(null);
	const folder = board?.folder ?? "";
	const project = board?.project ?? null;
	const boardKey = keyOf({ folder, project });
	/** The cards of a column in the order the board has them, those a filter hides included. */
	const columnRef = useRef<(status: string) => string[]>(() => []);
	const client = useMemo(
		() =>
			new BoardClient(
				{ folder, project },
				(reason) => new Promise((resolve) => setQuestion({ reason, answer: resolve })),
				(status, shown, moved) => wholeOrder(columnRef.current(status), shown, moved),
			),
		[folder, project],
	);
	const answer = (yes: boolean) => {
		question?.answer(yes);
		setQuestion(null);
	};
	const config = board?.config;
	const statuses = config?.statuses ?? [];
	const { filter, setFilter, open: filterOpen, setOpen: setFilterOpen } = useFilter(saved, board, tasks);
	const filtered = countFilters(filter) > 0;
	const parts = useMemo(() => stateParts(tasks, config?.statuses ?? []), [tasks, config]);
	const visibleTasks = useMemo(() => applyFilter(tasks, filter), [tasks, filter]);
	const choices = useMemo(() => filterChoices(tasks, config?.priorities), [tasks, config]);
	const nesting = useMemo<TaskNesting>(
		() => ({ all: createTaskHierarchy(tasks), visible: createTaskHierarchy(visibleTasks), isFiltered: filtered }),
		[tasks, visibleTasks, filtered],
	);
	columnRef.current = (status) => {
		const resolve = createStatusResolver(statuses);
		return sortTasksForStatus(tasks.filter((task) => resolve(task.status) === resolve(status)), status, statuses).map((task) => task.id);
	};
	const wide = useWide();
	const beside = !inPanel && wide;
	const closeFilter = useCallback(() => setFilterOpen(false), [setFilterOpen]);
	const closeFolders = useCallback(() => setFoldersOpen(false), []);
	const folders = failure?.folders ?? board?.folders ?? [];
	const show = (where: Partial<Where>) => {
		navigate("/board", { replace: true });
		keepView({ left: 0, tops: {} });
		choose(where);
	};
	const filterPanel = board && filterOpen && (
		<FilterPanel filter={filter} onChange={setFilter} choices={choices} beside={beside} onClose={closeFilter} />
	);
	const taskStatuses = useMemo(() => {
		const resolve = createStatusResolver(config?.statuses ?? []);
		return new Map(tasks.map((task) => [taskMotionKey(task.id), resolve(task.status)]));
	}, [tasks, config]);
	const openTask = useOpenTask();
	const location = useAddressBarLocation();
	const routeError = readTaskRouteState(location.state).taskRouteError;

	useEffect(() => {
		if (board) keepView({ folder, project, address: location.pathname + location.search });
	}, [board, folder, project, location]);
	// An open task belongs to its board. When another one shows than before, it closes, as that one may have a task with the same ID.
	const last = useRef(savedWhere(saved));
	useEffect(() => {
		if (!board) return;
		const moved = last.current && !isAt(last.current, board);
		last.current = { folder, project };
		if (moved) navigate("/board", { replace: true });
	}, [board, folder, project, navigate]);
	const shown = Boolean(board);
	// Nothing to hang on without a board; it must not open by itself with the next one.
	useEffect(() => (shown ? undefined : closeFolders()), [shown, closeFolders]);
	useEffect(() => (shown ? restoreScroll(saved) : undefined), [shown, saved]);

	if (failure && !board) return <NoBoard failure={failure} onRetry={refresh} onAdded={choose} />;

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
							<BoardHeader
								board={board}
								count={tasks.length}
								shown={visibleTasks.length}
								filtered={filtered}
								done={done}
								parts={parts}
								action={
									board && (
										<>
											<FoldersButton
												open={foldersOpen}
												onToggle={() => {
													// Both open at the same place.
													if (!beside) closeFilter();
													setFoldersOpen(!foldersOpen);
												}}
											/>
											{tasks.length > 0 && (
												<FilterButton
													filter={filter}
													open={filterOpen}
													onToggle={() => {
														closeFolders();
														setFilterOpen(!filterOpen);
													}}
												/>
											)}
										</>
									)
								}
								popover={
									foldersOpen ? (
										<FoldersPanel folders={folders} projects={board?.projects ?? []} onAdded={show} onRemoved={refresh} onClose={closeFolders} />
									) : (
										!beside && filterPanel
									)
								}
								onProject={show}
							>
								<ActiveFilters filter={filter} onChange={setFilter} />
								{!failure && board && board.problems.length > 0 && (
									// Whole reasons, but never so many that no board is left.
									<div role="alert" className="flex max-h-[50vh] flex-col gap-2 overflow-y-auto rounded-control bg-blocked-bg px-3 py-2 text-sm text-blocked wrap-anywhere">
										{board.problems.map(({ folder, message }) => (
											<p key={folder + message}>{message}</p>
										))}
									</div>
								)}
								{failure && (
									<p role="alert" className="max-h-[50vh] overflow-y-auto rounded-control bg-blocked-bg px-3 py-2 text-sm text-blocked whitespace-pre-line wrap-anywhere">
										{failure.message}
									</p>
								)}
							</BoardHeader>
							<div className="flex min-h-0 flex-1">
							{beside && filterPanel}
							{filtered && !visibleTasks.length && (
								<div role="status" className="flex flex-1 flex-col items-center gap-2 px-4 pt-16 text-center text-sm text-ink-2">
									{t("tasks.noTasksMatch")}
									<ClearFilters onChange={setFilter} />
								</div>
							)}
							{/* Hidden, not taken away: it keeps its scroll position. */}
							<div
								className={`flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto ${filtered && !visibleTasks.length ? "hidden" : ""}`}
								onClickCapture={(event) => {
									// A click on a card's label filters by it. A drag that starts there still moves the card, and with Cmd, Ctrl or Shift the click selects it.
									const label = (event.target as Element).closest<HTMLElement>("[data-label]")?.dataset.label;
									if (!label || event.metaKey || event.ctrlKey || event.shiftKey) return;
									event.preventDefault();
									event.stopPropagation();
									setFilter({ ...filter, labels: toggle(filter.labels, label) });
								}}
							>
								<TaskMotion statuses={taskStatuses}>
									<Board
										key={boardKey}
										tasks={tasks}
										visibleTasks={visibleTasks}
										filterKey={filtered ? JSON.stringify(filter) : ""}
										nesting={nesting}
										onOpenTask={openTask}
										onRefreshData={refresh}
										onTasksUpdated={(moved) => applyMoved({ folder, project }, moved)}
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
						</div>
						{board && (
							<BoardAccess client={client} canWrite={false}>
								<OpenTask
									key={boardKey}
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

/** Before there is a board: why, and what to do. A field for a folder and the ones that fail, unless the command is the trouble. */
function NoBoard({ failure, onRetry, onAdded }: { failure: Failure; onRetry: () => Promise<void>; onAdded: (where: Partial<Where>) => void }) {
	const { t } = useI18n();
	const first = failure.code === "no-folder";
	const command = failure.code === "no-backlog" || failure.code === "old-backlog";
	return (
		<main className="flex h-full flex-col overflow-y-auto p-6">
			<div className="m-auto flex w-full max-w-md flex-col gap-3">
				<p className="font-medium text-ink">
					{first ? "Choose a board folder" : command ? "Backlog.md is needed" : t("tasks.failedToLoad")}
				</p>
				<p role={first ? undefined : "alert"} className="text-sm text-ink-2 whitespace-pre-line wrap-anywhere">
					{first ? "The folder of a project with a Backlog.md board, or of a Backlog.md workspace. You can add more later." : failure.message}
				</p>
				{command && (
					<p className="text-sm text-ink-2">
						<a href="https://github.com/MrLesk/Backlog.md#readme" className="text-ink underline underline-offset-2">How to install Backlog.md</a>
					</p>
				)}
				{!first && (
					<div>
						<Button variant={command ? "primary" : "secondary"} type="button" onClick={() => void onRetry()}>{t("common.retry")}</Button>
					</div>
				)}
				{!command && (
					<>
						{Boolean(failure.folders?.length) && <FolderList folders={failure.folders ?? []} projects={[]} onRemoved={onRetry} />}
						<AddFolder onAdded={onAdded} />
					</>
				)}
			</div>
		</main>
	);
}
