import { Link, Navigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Activity, BarChart3, Languages, Mic2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import LanguageSelector from "@/components/shared/LanguageSelector";
import { MachineBadge } from "@/components/shared";
import { useAuth } from "@/contexts/AuthContext";
import { analyticsEnabled } from "@/lib/analytics";
import { MACHINE_TYPES } from "@/lib/machines";

const FEATURES = [
  { key: "tracking", icon: Mic2 },
  { key: "analytics", icon: BarChart3 },
  { key: "machines", icon: Activity },
  { key: "bilingual", icon: Languages },
] as const;

/** Rendered immediately (no blank page while the session is checked). */
export default function Landing() {
  const { t, i18n } = useTranslation("auth");
  const { user } = useAuth();
  if (user) return <Navigate to="/dashboard" replace />;
  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <div className="k-beam" aria-hidden="true" />
      <header className="sticky top-0 z-30 border-b border-border bg-background/90 backdrop-blur">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3 px-5 py-2.5">
          <Link to="/" className="flex touch:min-h-11 items-center gap-2.5">
            <img src="/favicon.svg" alt="" className="h-7 w-7 shrink-0 rounded-md" />
            <span className="text-base font-semibold tracking-[-0.02em]">
              {t("common:appName")}
            </span>
            <span className="text-[10px] text-[var(--k-primary-light)]" aria-hidden="true">
              ◆
            </span>
          </Link>
          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
            <LanguageSelector />
            <ThemeToggle />
            <Button variant="outline" size="sm" asChild>
              <Link to="/login">{t("landing.nav.signIn")}</Link>
            </Button>
            <Button size="sm" className="hidden sm:inline-flex" asChild>
              <Link to="/register">{t("landing.nav.getStarted")}</Link>
            </Button>
          </div>
        </div>
      </header>
      <main className="flex-1">
        <section className="max-w-5xl mx-auto px-5 pt-10 pb-8 sm:pt-14 sm:pb-10">
          <div className="obsidian-stage rounded-2xl border px-5 py-10 sm:px-10 sm:py-14 text-center">
            <div className="mb-5 flex flex-wrap justify-center gap-2">
              {MACHINE_TYPES.map((m) => (
                <MachineBadge key={m} type={m} className="px-2.5 py-0.5" />
              ))}
            </div>
            <h1 className="mx-auto max-w-3xl text-3xl sm:text-5xl font-semibold tracking-[-0.03em] leading-[1.1] text-balance">
              {t("landing.hero.title")}
            </h1>
            <p className="mx-auto mt-5 max-w-2xl text-base sm:text-lg text-muted-foreground leading-relaxed">
              {t("landing.hero.subtitle")}
            </p>
            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <Button size="lg" asChild>
                <Link to="/register">{t("landing.hero.cta")}</Link>
              </Button>
              <Button variant="outline" size="lg" asChild>
                <Link to="/demo">{t("landing.hero.demo")}</Link>
              </Button>
              <Button variant="ghost" size="lg" asChild>
                <Link to="/login">{t("landing.nav.signIn")}</Link>
              </Button>
            </div>
          </div>
        </section>

        <figure className="max-w-5xl mx-auto px-5 pb-12">
          <div className="rounded-2xl border border-[var(--k-border-strong)] bg-card p-2 sm:p-3 obsidian-specular">
            <div className="flex items-center gap-1.5 px-2 pb-2.5 pt-0.5" aria-hidden="true">
              <span className="h-2.5 w-2.5 rounded-full bg-border" />
              <span className="h-2.5 w-2.5 rounded-full bg-border" />
              <span className="h-2.5 w-2.5 rounded-full bg-border" />
              <span className="ml-2 font-mono text-[11px] text-muted-foreground">
                {t("common:appName")} · {t("common:nav.dashboard")}
              </span>
            </div>
            <img
              className="w-full rounded-lg border border-border"
              src={
                i18n.resolvedLanguage === "ja"
                  ? "/preview-dashboard-ja.png"
                  : "/preview-dashboard.png"
              }
              width={1280}
              height={900}
              alt={t("landing.preview")}
            />
          </div>
        </figure>

        <section className="max-w-5xl mx-auto px-5 pb-20 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map(({ key, icon: Icon }) => (
            <div
              key={key}
              className="rounded-[10px] border border-border bg-card p-5 obsidian-specular transition-colors hover:border-[var(--k-border-strong)]"
            >
              <div className="mb-3.5 inline-flex h-9 w-9 items-center justify-center rounded-md border border-[var(--k-primary-ring)] bg-[var(--k-primary-tint)] text-[var(--k-primary-light)]">
                <Icon className="h-4 w-4" aria-hidden="true" />
              </div>
              <h2 className="text-[15px] font-semibold tracking-[-0.015em]">
                {t(`landing.features.${key}.title`)}
              </h2>
              <p className="mt-2 text-sm text-muted-foreground leading-relaxed">
                {t(`landing.features.${key}.description`)}
              </p>
            </div>
          ))}
        </section>
      </main>
      <footer className="border-t border-border bg-rail/60 py-6 px-6 text-center text-xs text-muted-foreground space-y-1">
        <p>{t("landing.footer")}</p>
        {analyticsEnabled() && <p>{t("common:privacy.analytics")}</p>}
      </footer>
    </div>
  );
}
