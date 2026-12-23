import { useTranslation } from "react-i18next";
import { useLanguageSwitch } from "@/hooks/useLanguageSwitch";
import { LANGUAGES } from "@/i18n";
import Segmented from "./Segmented";

/** Language switch; for signed-in users the choice is saved in the profile. */
export default function LanguageSelector({ className }: { className?: string }) {
  const { t } = useTranslation();
  const { current, setLanguage } = useLanguageSwitch();
  return (
    <Segmented
      label={t("language")}
      options={LANGUAGES.map((lng) => ({ value: lng, label: t(`languages.${lng}`), lang: lng }))}
      value={current}
      onChange={setLanguage}
      className={className}
    />
  );
}
