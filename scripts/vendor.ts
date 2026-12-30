// Copies the files of Backlog.md that the board uses from a checkout into vendor/backlog, with the patches below.
// bun scripts/vendor.ts <checkout>
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { Glob } from "bun";
import { build } from "./build";

const root = resolve(import.meta.dir, "..");
const target = resolve(root, "vendor/backlog");
const checkout = resolve(process.argv[2] ?? "");

// The board of this plugin moves tasks but does not create them, so its columns have no "add task" controls. Columns and
// status marks say which color their state has in Orca's theme (web/states.ts), labels their name, for the filter,
// and priorities how many bars they fill, for their color.
const PATCHES = [
	{ file: "web/components/Board.tsx", from: "    onQuickCreateTask: handleQuickCreateTask,\n", to: "" },
	{
		file: "web/components/StatusMark.tsx",
		from: "import { createStatusResolver } from \"../../utils/terminal-status.ts\";\n",
		to: "import { stateProps } from \"@board/states\";\nimport { createStatusResolver } from \"../../utils/terminal-status.ts\";\n",
	},
	{
		file: "web/components/StatusMark.tsx",
		from: "<span data-status-mark className=\"inline-flex size-3.5 shrink-0\" {...accessibilityProps}>",
		to: "<span data-status-mark {...stateProps(status, statuses)} className=\"inline-flex size-3.5 shrink-0\" {...accessibilityProps}>",
	},
	{
		file: "web/components/BoardColumn.tsx",
		from: "import StatusMark from \"./StatusMark\";\n",
		to: "import { stateProps } from \"@board/states\";\nimport StatusMark from \"./StatusMark\";\n",
	},
	{
		file: "web/components/BoardColumn.tsx",
		from: "\t\t\tdata-motion-group={title}\n",
		to: "\t\t\tdata-motion-group={title}\n\t\t\t{...stateProps(title, columnTitles)}\n",
	},
	{
		file: "web/components/TaskTags.tsx",
		from: "<span key={label} title={label} className={`${CHIP} bg-surface-2`}>",
		to: "<span key={label} data-label={label} title={label} className={`${CHIP} bg-surface-2`}>",
	},
	{
		file: "web/components/PriorityBars.tsx",
		from: "<span role=\"img\" aria-label={name} title={name} className=\"inline-flex shrink-0\">",
		to: "<span role=\"img\" data-priority-bars={filledBars} aria-label={name} title={name} className=\"inline-flex shrink-0\">",
	},
];

const scratch = await mkdtemp(join(tmpdir(), "backlog-md-kanban-"));
const used = new Set(await build(checkout, scratch));
await rm(scratch, { recursive: true });
// The worker places a card with the same rules.
used.add("core/reorder.ts");
// Styles import each other and the fonts by themselves; the bundler does not name them.
for await (const file of new Glob("web/{styles,fonts}/*").scan(join(checkout, "src"))) used.add(file);

await rm(target, { recursive: true, force: true });
for (const file of used) {
	await mkdir(dirname(join(target, "src", file)), { recursive: true });
	await cp(join(checkout, "src", file), join(target, "src", file));
}
await cp(join(checkout, "LICENSE"), join(target, "LICENSE"));
for (const { file, from, to } of PATCHES) {
	const path = join(target, "src", file);
	const text = await readFile(path, "utf8");
	if (text.split(from).length !== 2) throw new Error(`The patch of ${file} no longer fits.`);
	await writeFile(path, text.replace(from, to));
}
const { version } = JSON.parse(await readFile(join(checkout, "package.json"), "utf8"));
console.log(`Copied ${used.size} files of Backlog.md ${version}.`);
