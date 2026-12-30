// Writes THIRD_PARTY_NOTICES.md: Backlog.md, its fonts, and the packages that are really in the bundle, each with its license text.
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dir, "..");

export async function writeNotices(inputs: string[]): Promise<void> {
	const folders = new Set<string>();
	for (const input of inputs) {
		const at = /^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(resolve(root, input));
		if (at) folders.add(at[1] as string);
	}
	const parts = [
		"# Third-party notices\n\nThis plugin contains the code below. Each part keeps its own license.",
		`## Backlog.md 2.1.1\n\nhttps://github.com/MrLesk/Backlog.md, tag v2.1.1. Its web board, task panel and styles are in \`vendor/backlog\` and, built, in \`board/\`. Changed: the columns of \`Board.tsx\` have no "add task" control, and \`BoardColumn.tsx\` and \`StatusMark.tsx\` name their state, and \`TaskTags.tsx\` its labels (\`scripts/vendor.ts\`), and the files that \`scripts/build.ts\` lists are replaced by those in \`web/swaps\`.\n\n\`\`\`text\n${(await readFile(join(root, "vendor/backlog/LICENSE"), "utf8")).trim()}\n\`\`\``,
		`## Geist and Geist Mono\n\nhttps://github.com/vercel/geist-font, as shipped with Backlog.md, inside \`board/board.css\`.\n\n\`\`\`text\n${(await readFile(join(root, "vendor/backlog/src/web/fonts/OFL.txt"), "utf8")).trim()}\n\`\`\``,
		`## Todo Kanso 0.5.3\n\nThe way the board colors its states, in \`web/states.ts\` and \`web/orca-theme.css\`, follows this plugin: the order of the hues, where they show, and finished cards that recede.\n\n\`\`\`text\n${(await readFile(join(root, "web/KANSO-LICENSE"), "utf8")).trim()}\n\`\`\``,
	];
	const missing: string[] = [];
	for (const folder of [...folders].sort()) {
		const { name, version, license } = JSON.parse(await readFile(join(folder, "package.json"), "utf8"));
		const file = (await readdir(folder)).find((entry) => /^licen[cs]e/i.test(entry));
		if (!file) missing.push(`${name} (${license})`);
		const text = file ? (await readFile(join(folder, file), "utf8")).trim() : "The package has no license file.";
		parts.push(`## ${name} ${version}\n\n${license}\n\n\`\`\`text\n${text}\n\`\`\``);
	}
	await writeFile(join(root, "THIRD_PARTY_NOTICES.md"), `${parts.join("\n\n")}\n`);
	console.log(`${folders.size} packages in the notices${missing.length ? `; without a license file: ${missing.join(", ")}` : ""}`);
}
