import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAccountGuard, useAuth } from "@/contexts/AuthContext";
import { ErrorState, PageSkeleton } from "@/components/shared/chrome";

/** Sends signed-out visitors to /login and brings them back afterwards (?next=). */
export default function ProtectedRoute({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const { user, loading, unavailable, retry } = useAuth();
  const location = useLocation();
  if (loading) {
    return (
      <div className="p-6 max-w-5xl mx-auto">
        <PageSkeleton />
      </div>
    );
  }
  if (unavailable && !user) {
    return (
      <main className="p-6 max-w-xl mx-auto py-16">
        <ErrorState message={t("session.unavailable")} onRetry={() => void retry()} />
      </main>
    );
  }
  if (!user) {
    const next = location.pathname + location.search;
    return <Navigate to={`/login?next=${encodeURIComponent(next)}`} replace />;
  }
  return <PrivatePage>{children}</PrivatePage>;
}

function PrivatePage({ children }: { children: ReactNode }) {
  useAccountGuard();
  return <>{children}</>;
}

/** Only same-site paths are accepted as a redirect target (no //host, \\host or control chars). */
export function safeNext(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\"))
    return "/dashboard";
  if (/[\p{Cc}\\]/u.test(raw)) return "/dashboard";
  return raw;
}
