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

// The board of this plugin moves tasks but does not create them, so its columns have no "add task" controls.
const PATCHES = [
	{ file: "web/components/Board.tsx", from: "    onQuickCreateTask: handleQuickCreateTask,\n", to: "" },
];

const scratch = await mkdtemp(join(tmpdir(), "backlog-board-"));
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
