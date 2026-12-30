// Bundles the board tab into board/, which Orca loads. `--from <checkout>` builds from a Backlog.md checkout instead of
// vendor/backlog and reports the files it used, for scripts/vendor.ts.
import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import tailwind from "bun-plugin-tailwind";
import { writeNotices } from "./notices";

const root = resolve(import.meta.dir, "..");
const SWAPS: Record<string, string> = {
	"web/contexts/BrowserAccessContext.tsx": "access.tsx",
	"web/contexts/ThemeContext.tsx": "theme.tsx",
	"web/contexts/WorkspaceContext.tsx": "workspace.tsx",
	"web/lib/api.ts": "api.ts",
	"web/utils/mermaid.ts": "mermaid.ts",
	"web/components/MarkdownEditor.tsx": "nothing.tsx",
	"web/components/TaskFileViewer.tsx": "nothing.tsx",
};
const ENDINGS = ["", ".ts", ".tsx", "/index.ts", "/index.tsx"];

export async function build(backlog = resolve(root, "vendor/backlog"), outdir = resolve(root, "board")): Promise<string[]> {
	const src = resolve(backlog, "src");
	const used = new Set<string>();
	const file = (path: string) => ENDINGS.map((ending) => path + ending).find((path) => /\.\w+$/.test(path) && existsSync(path));
	const swap: Bun.BunPlugin = {
		name: "backlog",
		setup(builder) {
			// What the patched files of Backlog.md take from this plugin.
			builder.onResolve({ filter: /^@board\// }, ({ path }) => ({ path: resolve(root, "web", `${path.slice("@board/".length)}.ts`) }));
			builder.onResolve({ filter: /^(@backlog\/|\.)/ }, ({ path, importer }) => {
				const inside = path.startsWith("@backlog/");
				if (!inside && !importer.startsWith(src)) return undefined;
				const wanted = inside ? resolve(src, path.slice("@backlog/".length)) : resolve(dirname(importer), path);
				// Swapped files are not in vendor/, so they are matched by name, before looking for a file.
				const swapped = ENDINGS.map((ending) => SWAPS[wanted.slice(src.length + 1) + ending]).find(Boolean);
				if (swapped) return { path: resolve(root, "web/swaps", swapped) };
				const found = file(wanted);
				if (!found) return undefined;
				const name = found.slice(src.length + 1);
				used.add(name);
				return { path: found };
			});
		},
	};
	const result = await Bun.build({
		entrypoints: [resolve(root, "web/main.tsx")],
		outdir,
		target: "browser",
		format: "esm",
		minify: true,
		naming: "board.[ext]",
		define: { "process.env.NODE_ENV": '"production"' },
		plugins: [swap, tailwind],
		metafile: true,
		throw: false,
	});
	for (const log of result.logs) console.error(log);
	if (!result.success) process.exit(1);
	const page = await readFile(resolve(root, "web/index.html"), "utf8");
	await writeFile(resolve(outdir, "index.html"), page);
	// The same page for the side panel. It says where it is, because the page cannot find that out by itself.
	await writeFile(resolve(outdir, "panel.html"), page.replace("<html ", '<html data-place="panel" '));
	for (const output of result.outputs) console.log(output.path.slice(root.length + 1), `${Math.round(output.size / 1024)} KiB`);
	if (outdir === resolve(root, "board")) {
		await writeNotices([...Object.keys(result.metafile?.inputs ?? {}), "node_modules/tailwindcss/index.css"]);
	}
	return [...used].sort();
}

if (import.meta.main) {
	const from = process.argv.indexOf("--from");
	const used = await build(from > 0 ? resolve(process.argv[from + 1] as string) : undefined);
	console.log(`${used.length} files of Backlog.md`);
}
