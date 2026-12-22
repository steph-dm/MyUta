import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

type Theme = "light" | "dark";

interface ThemeContextValue {
  theme: Theme;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);
const STORAGE_KEY = "theme";
const META_COLORS: Record<Theme, string> = { light: "#f6f7f9", dark: "#010102" };
let pendingThemeRaf: number | null = null;

/** Reads what public/theme-init.js already applied before the first paint. */
function initialTheme(): Theme {
  if (document.documentElement.classList.contains("dark")) return "dark";
  if (document.documentElement.classList.contains("light")) return "light";
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // storage unavailable
  }
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function applyTheme(theme: Theme) {
  const root = document.documentElement;
  root.classList.add("theme-switching");
  root.classList.remove("light", "dark");
  root.classList.add(theme);
  root.dataset.theme = theme;
  // The browser UI colour follows the in-app switch, not only the OS setting.
  document
    .querySelectorAll('meta[name="theme-color"]')
    .forEach((m) => m.setAttribute("content", META_COLORS[theme]));
  // Force style flush while transitions are disabled, then restore transitions next frame.
  void root.offsetWidth;
  if (pendingThemeRaf !== null && typeof cancelAnimationFrame === "function") {
    cancelAnimationFrame(pendingThemeRaf);
  }
  if (typeof requestAnimationFrame === "function") {
    pendingThemeRaf = requestAnimationFrame(() => {
      pendingThemeRaf = null;
      root.classList.remove("theme-switching");
    });
  } else {
    root.classList.remove("theme-switching");
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(initialTheme);

  useEffect(() => {
    applyTheme(theme);
    try {
      localStorage.setItem(STORAGE_KEY, theme);
    } catch {
      // storage unavailable
    }
  }, [theme]);

  const toggleTheme = useCallback(() => setTheme((t) => (t === "light" ? "dark" : "light")), []);
  const value = useMemo(() => ({ theme, toggleTheme }), [theme, toggleTheme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used within ThemeProvider");
  return ctx;
}
