// The board folders: a button in the header, and what it opens, the list to take one off and a field to add one.
import { type FormEvent, useEffect, useId, useRef, useState } from "react";
import { Button, IconButton } from "@backlog/web/components/ui";
import { INPUT_FIELD } from "@backlog/web/components/ui/controls";
import { CloseIcon, PlusIcon } from "@backlog/web/components/ui/icons";
import { askWorker } from "./ask";
import type { Failure, ListedFolder, Project, Where } from "../src/protocol";

const FOLDERS_PANEL = "board-folders";

/** What a request that never reached the worker looks like. */
const broken = (error: Error): Failure => ({ ok: false, code: "failed", message: error.message });

export function FoldersButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
	return (
		<Button
			variant="quiet"
			size="sm"
			active={open}
			aria-expanded={open}
			aria-controls={FOLDERS_PANEL}
			aria-label="Add or remove board folders"
			title="Add or remove board folders"
			onClick={onToggle}
		>
			<svg viewBox="0 0 16 16" className="size-4" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
				<path d="M2 12V4a1 1 0 0 1 1-1h3.2l1.6 1.8H13a1 1 0 0 1 1 1V12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1zM8 7v3.6M6.2 8.8h3.6" />
			</svg>
		</Button>
	);
}

export function FolderList({ folders, projects, onRemoved }: { folders: ListedFolder[]; projects: Project[]; onRemoved: () => unknown }) {
	const [refused, setRefused] = useState<string | null>(null);
	const list = useRef<HTMLUListElement>(null);
	const remove = async (folder: string) => {
		const answer = await askWorker("folder.remove", { folder }).catch(broken);
		setRefused(answer.ok ? null : answer.message);
		if (!answer.ok) return;
		// The button goes with its row, so the keyboard goes on from the field below.
		list.current?.parentElement?.parentElement?.querySelector("input")?.focus();
		await onRemoved();
	};
	return (
		<div className="flex flex-col gap-1.5">
			<ul ref={list} aria-label="Board folders" className="flex flex-col">
				{folders.map(({ set, folder }) => {
					const names = projects.filter((item) => item.folder === folder).map((item) => item.name);
					return (
						<li key={folder} className="flex items-center gap-2 border-b border-line-soft py-1.5 first:pt-0 last:border-0">
							<span className="flex min-w-0 flex-1 flex-col">
								<span className="text-sm text-ink wrap-anywhere">{set}</span>
								{names.length > 0 && <span className="text-xs text-ink-3 wrap-anywhere">{names.join(", ")}</span>}
							</span>
							<IconButton
								size="sm"
								label={`Remove ${set} from the list. Its files stay.`}
								title="Remove from the list. Its files stay."
								onClick={() => void remove(folder)}
							>
								<CloseIcon />
							</IconButton>
						</li>
					);
				})}
			</ul>
			{refused && <p role="alert" className="text-sm text-blocked wrap-anywhere">{refused}</p>}
		</div>
	);
}

export function AddFolder({ onAdded }: { onAdded: (where: Partial<Where>) => void }) {
	const [folder, setFolder] = useState("");
	const [refused, setRefused] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);
	const reason = useId();
	const add = async (event: FormEvent) => {
		event.preventDefault();
		if (saving || !folder.trim()) return;
		setSaving(true);
		const answer = await askWorker("folder.add", { folder }).catch(broken);
		setSaving(false);
		setRefused(answer.ok ? null : answer.message);
		if (!answer.ok) return;
		setFolder("");
		onAdded(answer.where);
	};
	return (
		<form onSubmit={(event) => void add(event)} className="flex flex-col gap-1.5">
			<div className="flex items-center gap-2">
				<input
					type="text"
					aria-label="Folder to add: a full path, or one that starts with ~/"
					aria-invalid={Boolean(refused)}
					aria-describedby={refused ? reason : undefined}
					value={folder}
					onChange={(event) => setFolder(event.target.value)}
					spellCheck={false}
					autoCapitalize="off"
					placeholder="~/my-project"
					className={`${INPUT_FIELD} min-w-0 flex-1`}
				/>
				<IconButton type="submit" variant="primary" label="Add the folder" loading={saving} disabled={!folder.trim()}>
					<PlusIcon />
				</IconButton>
			</div>
			{refused && <p id={reason} role="alert" className="text-sm text-blocked whitespace-pre-line wrap-anywhere">{refused}</p>}
		</form>
	);
}

interface FoldersPanelProps {
	folders: ListedFolder[];
	projects: Project[];
	onAdded: (where: Partial<Where>) => void;
	onRemoved: () => unknown;
	onClose: () => void;
}

export function FoldersPanel({ folders, projects, onAdded, onRemoved, onClose }: FoldersPanelProps) {
	const panel = useRef<HTMLDivElement>(null);
	const button = () => document.querySelector<HTMLElement>(`[aria-controls="${FOLDERS_PANEL}"]`);
	useEffect(() => panel.current?.querySelector("input")?.focus({ preventScroll: true }), []);
	useEffect(() => {
		const outside = (event: PointerEvent) => {
			const target = event.target as Element;
			if (!panel.current?.contains(target) && !target.closest(`[aria-controls="${FOLDERS_PANEL}"]`)) onClose();
		};
		document.addEventListener("pointerdown", outside, true);
		return () => document.removeEventListener("pointerdown", outside, true);
	}, [onClose]);
	const close = () => {
		onClose();
		button()?.focus();
	};
	return (
		<div
			ref={panel}
			id={FOLDERS_PANEL}
			role="group"
			aria-label="Board folders"
			onKeyDown={(event) => {
				if (event.key !== "Escape") return;
				event.stopPropagation();
				close();
			}}
			className="absolute top-full right-2 z-30 mt-1 flex max-h-[min(28rem,calc(100vh-4rem))] w-[min(22rem,calc(100vw-1rem))] flex-col gap-3 overflow-y-auto overscroll-contain rounded-control border border-line bg-surface p-3 shadow-lg"
		>
			<FolderList folders={folders} projects={projects} onRemoved={onRemoved} />
			<AddFolder
				onAdded={(where) => {
					close();
					onAdded(where);
				}}
			/>
		</div>
	);
}
