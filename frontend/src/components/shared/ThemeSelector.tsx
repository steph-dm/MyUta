import { useTranslation } from "react-i18next";
import { THEME_CHOICES, useTheme } from "@/contexts/ThemeContext";
import Segmented from "./Segmented";

/** System follows the device and stores nothing; Light and Dark are kept on this device. */
export default function ThemeSelector({ className }: { className?: string }) {
  const { t } = useTranslation();
  const { choice, setChoice } = useTheme();
  return (
    <Segmented
      label={t("theme")}
      options={THEME_CHOICES.map((c) => ({ value: c, label: t(`themes.${c}`) }))}
      value={choice}
      onChange={setChoice}
      className={className}
    />
  );
}
