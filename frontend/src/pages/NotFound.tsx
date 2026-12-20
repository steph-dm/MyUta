import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Mic2 } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Public page: signed-out visitors see it too (no redirect). */
export default function NotFound() {
  const { t } = useTranslation();
  return (
    <main className="relative flex flex-col items-center justify-center min-h-screen bg-background text-center p-6">
      <div className="obsidian-beam fixed inset-x-0 top-0 pointer-events-none" aria-hidden="true" />
      <div className="obsidian-stage w-full max-w-md rounded-2xl border p-8 flex flex-col items-center">
        <div className="mb-4 inline-flex h-12 w-12 items-center justify-center rounded-lg border border-[var(--k-primary-ring)] bg-[var(--k-primary-tint)] text-[var(--k-primary-light)]">
          <Mic2 className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="font-mono text-4xl font-semibold tracking-tight mb-2">404</h1>
        <p className="font-medium text-foreground">{t("errors.notFoundTitle")}</p>
        <p className="mt-1 text-sm text-muted-foreground mb-6">{t("errors.notFoundDesc")}</p>
        <Button asChild>
          <Link to="/">{t("errors.backHome")}</Link>
        </Button>
      </div>
    </main>
  );
}
