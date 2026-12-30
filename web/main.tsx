import "./storage";
import "@backlog/web/styles/source.css";
import "./board.css";
import "./orca-theme.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { AddressBarLocationProvider } from "@backlog/web/contexts/AddressBarLocationContext";
import { I18nProvider } from "@backlog/web/contexts/I18nContext";
import { isLocalePreference, matchSupportedLocale } from "@backlog/web/i18n";
import type { Answer, Board } from "../src/protocol";
import { BoardPage } from "./BoardPage";
import { wearSavedColors } from "./colors";
import { scrollColumnsWhileDragging } from "./dragScroll";
import { ThemeProvider } from "./swaps/theme";
import { inPanel, readView } from "./view";

// The frame has no address bar and must never leave its page: web links open in the browser, any other link that
// the router did not take does nothing.
function keepInFrame(event: MouseEvent) {
	const link = (event.target as Element | null)?.closest?.("a[href]");
	if (!link) return;
	const href = link.getAttribute("href") ?? "";
	if (/^(https?|mailto):/i.test(href)) {
		event.preventDefault();
		event.stopPropagation();
		if (event.type === "click" || event.button === 1) void orca.shell?.openExternal(href).catch(() => {});
	} else if (event.type === "auxclick" || event.metaKey || event.ctrlKey || event.shiftKey) {
		event.preventDefault();
	}
}
document.addEventListener("click", keepInFrame, true);
document.addEventListener("auxclick", keepInFrame, true);
document.addEventListener("click", (event) => {
	if ((event.target as Element | null)?.closest?.("a[href]")) event.preventDefault();
});

scrollColumnsWhileDragging();

/** How long the page waits for its first board before it shows columns that are still loading. */
const FIRST_BOARD_MS = 2500;

async function start() {
	const colors = wearSavedColors();
	const first = await Promise.race([
		orca.plugin.request("board.load", {}).then((answer: Answer<{ board: Board }>) => (answer.ok ? answer.board : undefined), () => undefined),
		new Promise<undefined>((resolve) => setTimeout(resolve, FIRST_BOARD_MS)),
	]);
	// Orca counts the tab as loaded once it reads its document. The file is only what the tab hangs on: it stays as it is.
	if (!inPanel) await orca.document?.get().catch(() => undefined);
	await colors;
	const saved = readView();
	const locale = matchSupportedLocale(orca.locale) ?? "en";
	createRoot(document.getElementById("root") as HTMLElement).render(
		<StrictMode>
			<MemoryRouter initialEntries={[saved.address ?? "/board"]} useTransitions={false}>
				<AddressBarLocationProvider>
					<I18nProvider initialPreference={isLocalePreference(locale) ? locale : "en"}>
						<ThemeProvider>
							<BoardPage saved={saved} first={first} />
						</ThemeProvider>
					</I18nProvider>
				</AddressBarLocationProvider>
			</MemoryRouter>
		</StrictMode>,
	);
}
void start();
