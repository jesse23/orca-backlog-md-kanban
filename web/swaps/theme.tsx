// Takes the place of Backlog.md's contexts/ThemeContext. Orca sets `light` or `dark` on <html>, which its styles already follow.
import { createContext, type ReactNode, useContext, useEffect, useState } from "react";

type Theme = "light" | "dark";
type ThemeValue = { theme: Theme; toggleTheme: () => void };
const read = (): Theme => (document.documentElement.classList.contains("dark") ? "dark" : "light");
const ThemeContext = createContext<ThemeValue>({ theme: "light", toggleTheme: () => {} });

export const useTheme = () => useContext(ThemeContext);
export const useOptionalTheme = (): ThemeValue | undefined => useContext(ThemeContext);

export function ThemeProvider({ children }: { children: ReactNode }) {
	const [theme, setTheme] = useState(read);
	useEffect(() => {
		const observer = new MutationObserver(() => setTheme(read()));
		observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
		return () => observer.disconnect();
	}, []);
	return <ThemeContext.Provider value={{ theme, toggleTheme: () => {} }}>{children}</ThemeContext.Provider>;
}
