import { useId } from "react";
import { useTranslation } from "react-i18next";
import { useLanguageSwitch } from "@/hooks/useLanguageSwitch";
import { LANGUAGES } from "@/i18n";
import { cn } from "@/lib/utils";

/** Language switch; for signed-in users the choice is saved in the profile. */
export default function LanguageSelector({ className }: { className?: string }) {
  const { t } = useTranslation();
  const { current, setLanguage } = useLanguageSwitch();
  const name = `language-${useId()}`;

  return (
    <div
      role="radiogroup"
      aria-label={t("language")}
      className={cn(
        "inline-flex items-center rounded-md border border-border bg-raised p-0.5 text-xs",
        className,
      )}
    >
      {LANGUAGES.map((lng) => (
        <label key={lng} className="cursor-pointer">
          <input
            type="radio"
            name={name}
            value={lng}
            checked={current === lng}
            onChange={() => setLanguage(lng)}
            className="sr-only peer"
          />
          <span
            lang={lng}
            className={cn(
              "inline-flex items-center rounded-[5px] px-2 py-1 touch:min-h-11 touch:px-3 transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-ring",
              current === lng
                ? "bg-card text-foreground font-semibold border border-[var(--k-border-strong)]"
                : "border border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t(`languages.${lng}`)}
          </span>
        </label>
      ))}
    </div>
  );
}
