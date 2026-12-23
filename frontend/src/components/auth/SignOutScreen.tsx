import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth, type SignOutPhase } from "@/contexts/AuthContext";
import AuthShell from "@/pages/auth/AuthShell";

/**
 * Replaces the whole app from the click on "Log out" until the server has confirmed it, so a
 * shared computer never shows a login page while the account can still be opened.
 */
export default function SignOutScreen({ phase }: { phase: SignOutPhase }) {
  const { t } = useTranslation();
  const { logout, staySignedIn } = useAuth();
  const [checking, setChecking] = useState(false);
  if (phase === "pending")
    return (
      <AuthShell title={t("signOut.pending")}>
        <p role="status" className="flex justify-center py-2">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" aria-hidden="true" />
          <span className="sr-only">{t("signOut.pending")}</span>
        </p>
      </AuthShell>
    );
  return (
    <AuthShell title={t("signOut.failedTitle")}>
      <p
        role="alert"
        className="rounded-md border border-[var(--k-danger-ring)] bg-[var(--k-danger-bg)] p-3 text-sm text-[var(--k-danger-light)]"
      >
        {t("signOut.failedDesc")}
      </p>
      <Button className="w-full" disabled={checking} onClick={() => void logout()}>
        {t("signOut.retry")}
      </Button>
      <Button
        variant="outline"
        className="w-full"
        disabled={checking}
        onClick={() => {
          setChecking(true);
          void staySignedIn().finally(() => setChecking(false));
        }}
      >
        {t("signOut.stay")}
      </Button>
    </AuthShell>
  );
}
