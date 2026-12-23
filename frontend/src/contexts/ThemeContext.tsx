import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useMediaQuery } from "@/hooks/useMediaQuery";

type Theme = "light" | "dark";
/** "system" is never stored: public/theme-init.js takes any other text for light. */
export const THEME_CHOICES = ["system", "light", "dark"] as const;
export type ThemeChoice = (typeof THEME_CHOICES)[number];

interface ThemeContextValue {
  /** What is shown. */
  theme: Theme;
  /** What was chosen; "system" follows the device, also while the app is open. */
  choice: ThemeChoice;
  setChoice: (choice: ThemeChoice) => void;
  /** Quick switch between light and dark; counts as a choice. */
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);
const STORAGE_KEY = "theme";
const META_COLORS: Record<Theme, string> = { light: "#f6f7f9", dark: "#010102" };
let pendingThemeRaf: number | null = null;

/** Only somebody's choice is stored; nothing stored means "follow the system". */
function storedChoice(): ThemeChoice {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === "light" || saved === "dark") return saved;
  } catch {
    // storage unavailable
  }
  return "system";
}

function storeChoice(choice: ThemeChoice) {
  try {
    if (choice === "system") localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, choice);
  } catch {
    // storage unavailable: the choice lasts until the page is closed
  }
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
  const [choice, setChoiceState] = useState<ThemeChoice>(storedChoice);
  const systemDark = useMediaQuery("(prefers-color-scheme: dark)");
  const theme: Theme = choice === "system" ? (systemDark ? "dark" : "light") : choice;

  useEffect(() => applyTheme(theme), [theme]);

  const setChoice = useCallback((next: ThemeChoice) => {
    storeChoice(next);
    setChoiceState(next);
  }, []);
  const toggleTheme = useCallback(
    () => setChoice(theme === "light" ? "dark" : "light"),
    [setChoice, theme],
  );
  const value = useMemo(
    () => ({ theme, choice, setChoice, toggleTheme }),
    [theme, choice, setChoice, toggleTheme],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used within ThemeProvider");
  return ctx;
}
