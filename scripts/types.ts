// Checks the types of src/ and web/. The page imports files of Backlog.md, which has its own, looser settings: what is wrong
// there is not ours to fix, so only our own files count.
const own = /^(src|web)\//;
let wrong = 0;
await Promise.all(
	[".", "web"].map(async (project) => {
		const run = Bun.spawn(["bunx", "--no-install", "tsc", "--pretty", "false", "-p", project], { stdout: "pipe", stderr: "inherit" });
		const lines = (await new Response(run.stdout).text()).split("\n").filter(Boolean);
		const code = await run.exited;
		// "error TS…" without a file is about the settings, for example when .orca/types is missing.
		const ours = lines.filter((line) => own.test(line) || /^error /.test(line));
		if (code !== 0 && lines.length === 0) ours.push(`tsc -p ${project} ended with ${code}`);
		for (const line of ours) console.error(line);
		wrong += ours.length;
	}),
);
console.log(wrong ? `${wrong} type errors` : "Types are fine.");
process.exit(wrong ? 1 : 0);
