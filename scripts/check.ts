// Checks the documents: each scenario of a SPEC names a test that exists, and links between files lead somewhere.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { Glob } from "bun";

const root = resolve(process.argv[2] ?? join(import.meta.dir, ".."));
const files = (pattern: string) =>
	[...new Glob(pattern).scanSync({ cwd: root, dot: true })].filter((file) => !/(^|\/)(node_modules|vendor|\.git|\.orca)\//.test(file)).sort();
const read = (file: string) => readFileSync(join(root, file), "utf8");
const problems: string[] = [];

// Scenarios
const tests = new Set(files("src/**/*.test.ts").flatMap((file) => [...read(file).matchAll(/^test\((['"`])(.+?)\1,/gm)].map((found) => found[2])));
let scenarios = 0;
let byHand = 0;
for (const spec of files("harness/specs/*.md").filter((file) => !file.endsWith("/template.md"))) {
	const seen = new Set<string>();
	const section = /^## Scenarios$([\s\S]*?)(?=^## |$(?![\s\S]))/m.exec(read(spec))?.[1] ?? "";
	// A scenario begins with "- " at the start of a line and goes on until the next one or a heading.
	for (const [text] of section.matchAll(/^- [\s\S]*?(?=^- |^#|$(?![\s\S]))/gm)) {
		const id = /^- \*\*(S\d+)\*\* /.exec(text)?.[1];
		const at = `${spec}: ${id ?? `"${text.slice(2, 50).trim()}"`}`;
		scenarios++;
		if (!id) problems.push(`${at} has no number such as **S1**`);
		else if (seen.has(id)) problems.push(`${at} is there twice`);
		else seen.add(id);
		const named = [...text.matchAll(/^ {2}Test: `(.+)`$/gm)].map((found) => found[1] as string);
		for (const name of named) if (!tests.has(name)) problems.push(`${at} names a test that does not exist: ${name}`);
		if (named.length) continue;
		if (/^ {2}By hand: \S/m.test(text)) byHand++;
		else problems.push(`${at} has no test`);
	}
	if (!seen.size) problems.push(`${spec} has no scenarios`);
}

// Links
const withoutCode = (text: string) => text.replace(/^```[\s\S]*?^```/gm, "").replace(/`[^`\n]*`/g, (code) => (code.includes("](") ? "" : code));
const anchors = (file: string) =>
	new Set(
		[...read(file).replace(/^```[\s\S]*?^```/gm, "").matchAll(/^#+ (.+)$/gm)].map(([, title]) =>
			(title as string).toLowerCase().replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[^\p{L}\p{N}\s_-]/gu, "").trim().replace(/\s/g, "-"),
		),
	);
let links = 0;
const documents = files("**/*.md").filter((file) => file !== "THIRD_PARTY_NOTICES.md");
for (const file of documents) {
	const text = withoutCode(read(file));
	const targets = [...text.matchAll(/\]\(<?([^)\s>]+)>?[^)]*\)/g), ...text.matchAll(/\b(?:src|srcset|href)="([^"]+)"/g)].map((found) => found[1] as string);
	for (const target of targets) {
		if (/^([a-z][a-z+.-]*:|\/\/)/i.test(target)) continue;
		links++;
		const [path = "", anchor] = target.split("#");
		const full = path ? resolve(root, dirname(file), decodeURIComponent(path)) : join(root, file);
		if (relative(root, full).startsWith("..") || !existsSync(full)) problems.push(`${file} links to ${target}, which is not there`);
		else if (anchor && full.endsWith(".md") && !anchors(relative(root, full)).has(anchor)) problems.push(`${file} links to ${target}, but there is no such heading`);
	}
}

for (const problem of problems) console.error(problem);
console.log(`${scenarios} scenarios (${byHand} by hand), ${links} links in ${documents.length} documents: ${problems.length || "no"} problems`);
process.exit(problems.length ? 1 : 0);
