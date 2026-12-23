import { Moon, Sun } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useTheme } from "@/contexts/ThemeContext";
import { cn } from "@/lib/utils";

export const ThemeToggle = () => {
  const { theme, toggleTheme } = useTheme();
  const { t } = useTranslation();
  const isDark = theme === "dark";
  return (
    <button
      type="button"
      onClick={toggleTheme}
      role="switch"
      aria-checked={isDark}
      aria-label={t("actions.toggleTheme")}
      className={cn(
        "relative inline-flex h-6 w-11 shrink-0 before:absolute before:inset-x-0 before:-inset-y-[11px] items-center rounded-full border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        isDark
          ? "border-[var(--k-primary-ring)] bg-[var(--k-primary-tint)]"
          : "border-[var(--k-border-control)] bg-[var(--k-raised)]",
      )}
    >
      <span
        className={cn(
          "inline-flex h-4 w-4 items-center justify-center rounded-full bg-white transition-transform",
          isDark ? "translate-x-[22px]" : "translate-x-1",
        )}
      >
        {isDark ? (
          <Moon className="h-2.5 w-2.5 text-[#5e6ad2]" aria-hidden="true" />
        ) : (
          <Sun className="h-2.5 w-2.5 text-[#9a4e13]" aria-hidden="true" />
        )}
      </span>
    </button>
  );
};
