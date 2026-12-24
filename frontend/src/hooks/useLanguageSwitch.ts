import { useCallback } from "react";
import { useMutation } from "@apollo/client";
import { useTranslation } from "react-i18next";
import { toast } from "@/lib/toast";
import { UPDATE_PROFILE } from "@/graphql/account";
import { useAuth } from "@/contexts/AuthContext";
import { currentLanguage, type AppLanguage } from "@/i18n";
import { trackEvent } from "@/lib/analytics";
import { failedMessage } from "@/lib/errors";

/**
 * Single source of truth for switching UI language.
 * Updates i18next, records analytics, and persists to the signed-in user's profile.
 */
export function useLanguageSwitch() {
  const { i18n } = useTranslation();
  const { user } = useAuth();
  const [updateProfile] = useMutation(UPDATE_PROFILE);
  const current: AppLanguage = currentLanguage();

  const setLanguage = useCallback(
    (lng: AppLanguage) => {
      if (lng === current) return;
      void i18n.changeLanguage(lng).catch((err: unknown) => {
        console.warn("language_change_failed", { lng, error: String(err) });
      });
      trackEvent({ name: "change_language", data: { language: lng } });
      if (user) {
        void updateProfile({ variables: { input: { language: lng } } }).catch((err: unknown) => {
          console.warn("language_profile_persist_failed", { lng, error: String(err) });
          toast.error(failedMessage("language", err, i18n.t));
        });
      }
    },
    [current, i18n, updateProfile, user],
  );

  return { current, setLanguage };
}
