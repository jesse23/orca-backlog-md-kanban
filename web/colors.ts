// Which colors the board wears: Backlog.md's own, or Orca's theme (orca-theme.css). The choice is a setting of the plugin,
// so the side panel and the tab share it and it outlasts both.
import { useEffect, useState } from "react";

export type Colors = "backlog" | "orca";

function wear(colors: Colors): Colors {
	document.documentElement.dataset.colors = colors;
	return colors;
}

/** Before the board draws. Until then the page is plain, so it never flashes in the other colors. */
export async function wearSavedColors(): Promise<void> {
	wear(await orca.settings.get("colors").then((value: unknown) => (value === "orca" ? "orca" : "backlog"), () => "backlog" as const));
}

export function useColors(): { colors: Colors; choose: (next: Colors) => Promise<void> } {
	const [colors, setColors] = useState(() => (document.documentElement.dataset.colors as Colors) ?? "backlog");
	useEffect(() => {
		const changed = orca.settings.onDidChange(() => {
			void orca.settings.get("colors").then((value: unknown) => setColors(wear(value === "orca" ? "orca" : "backlog")), () => {});
		});
		return () => changed.dispose();
	}, []);
	const choose = async (next: Colors) => {
		setColors(wear(next));
		await orca.settings.set("colors", next);
	};
	return { colors, choose };
}
