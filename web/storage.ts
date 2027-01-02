// Some components remember a layout in localStorage, which a sandboxed frame may refuse. Then it lasts until Orca closes the page.
try {
	window.localStorage.getItem("probe");
} catch {
	const kept = new Map<string, string>();
	const storage = {
		getItem: (key: string) => kept.get(key) ?? null,
		setItem: (key: string, value: string) => void kept.set(key, String(value)),
		removeItem: (key: string) => void kept.delete(key),
	};
	Object.defineProperty(window, "localStorage", { value: storage, configurable: true });
}
