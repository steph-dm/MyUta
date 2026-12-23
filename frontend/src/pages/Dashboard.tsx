import { lazy, Suspense, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@apollo/client";
import { useTranslation } from "react-i18next";
import { CalendarDays, Camera, Mic2, Plus } from "lucide-react";
import { DASHBOARD } from "@/graphql/reviews";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorState, MachineBadge, MachineSection, PageSkeleton } from "@/components/shared";
import ReviewsTable from "@/components/reviews/ReviewsTable";
import { useAuth } from "@/contexts/AuthContext";
import { useServerInfo } from "@/hooks/useServerInfo";
import { issueColor } from "@/lib/constants";
import { MACHINES, MACHINE_TYPES } from "@/lib/machines";
import { cn } from "@/lib/utils";

const LogReviewDialog = lazy(() => import("@/components/reviews/LogReviewDialog"));

export default function Dashboard() {
  const { t } = useTranslation("dashboard");
  const { user } = useAuth();
  const { ocrEnabled } = useServerInfo();
  const [logOpen, setLogOpen] = useState(false);
  const [logMounted, setLogMounted] = useState(false);
  const openLog = () => {
    setLogMounted(true);
    setLogOpen(true);
  };
  const { data, loading, error, refetch } = useQuery(DASHBOARD);

  if (loading && !data) return <PageSkeleton />;
  if (error && !data) return <ErrorState onRetry={() => void refetch()} />;
  const stats = data!.dashboardStats;
  const logDialog = logMounted ? (
    <Suspense fallback={null}>
      <LogReviewDialog open={logOpen} onOpenChange={setLogOpen} />
    </Suspense>
  ) : null;

  if (stats.totalReviews === 0) {
    return (
      <Card className="obsidian-stage overflow-hidden">
        <div className="k-beam" aria-hidden="true" />
        <CardContent className="flex flex-col items-center py-14 px-6 text-center">
          <div className="mb-4 inline-flex h-14 w-14 items-center justify-center rounded-xl border border-[var(--k-primary-ring)] bg-[var(--k-primary-tint)] text-[var(--k-primary-light)]">
            <Mic2 className="h-7 w-7" aria-hidden="true" />
          </div>
          <h1 className="text-xl font-semibold tracking-[-0.02em] mb-2">
            {t("welcome", { name: user?.name ?? "" })}
          </h1>
          <p className="text-sm text-muted-foreground mb-6 max-w-md">{t("startReviewing")}</p>
          {ocrEnabled && (
            <div className="mb-6 w-full max-w-md rounded-lg border border-border bg-card/80 p-4 text-left space-y-2">
              <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <Camera className="h-4 w-4 text-[var(--k-primary-light)]" aria-hidden="true" />
                {t("ocrZero.title")}
              </p>
              <p className="text-xs text-muted-foreground leading-relaxed">{t("ocrZero.desc")}</p>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <Button onClick={openLog} className="gap-2 min-h-11">
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t("reviews:add")}
            </Button>
            {ocrEnabled && (
              <Button variant="outline" onClick={openLog} className="gap-2 min-h-11">
                <Camera className="h-4 w-4" aria-hidden="true" />
                {t("ocrZero.cta")}
              </Button>
            )}
          </div>
        </CardContent>
        {logDialog}
      </Card>
    );
  }

  const diff = stats.sessionsLast30Days - stats.sessionsPrev30Days;
  const byMachine = new Map(stats.machineStats.map((m) => [m.machineType, m]));
  const machinesByUse = [...MACHINE_TYPES].sort(
    (a, b) => (byMachine.get(b)?.reviewCount ?? 0) - (byMachine.get(a)?.reviewCount ?? 0),
  );
  const maxIssue = stats.commonIssues[0]?.count ?? 0;
  const hasMostPracticed = !!(stats.mostPracticed && stats.mostPracticed.count > 1);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-[-0.025em]">{t("common:nav.dashboard")}</h1>
        <Button onClick={openLog} className="gap-1.5">
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t("reviews:add")}
        </Button>
      </div>

      {/* Linear Obsidian KPI Bento */}
      <div className={cn("grid grid-cols-2 gap-3 sm:gap-4", hasMostPracticed && "lg:grid-cols-3")}>
        <Card>
          <CardHeader className="p-3.5 pb-1.5 sm:p-4 sm:pb-2">
            <CardDescription className="text-[11px] font-semibold uppercase tracking-[0.06em]">
              {t("stats.totalReviews")}
            </CardDescription>
            <CardTitle className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums tracking-[-0.02em]">
              {stats.totalReviews}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-3.5 pt-0 sm:p-4 sm:pt-0 text-xs text-muted-foreground">
            {t("stats.library", { songs: stats.totalSongs, artists: stats.totalArtists })}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="p-3.5 pb-1.5 sm:p-4 sm:pb-2">
            <CardDescription className="flex items-start gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] leading-tight">
              <CalendarDays className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{t("sessions.title")}</span>
            </CardDescription>
            <CardTitle className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums tracking-[-0.02em]">
              {stats.sessionsLast30Days}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-3.5 pt-0 sm:p-4 sm:pt-0">
            <p
              className={cn(
                "font-mono text-xs tabular-nums",
                stats.sessionsPrev30Days > 0 &&
                  (diff > 0
                    ? "text-[var(--k-known-text)]"
                    : diff < 0
                      ? "text-[var(--k-danger-light)]"
                      : "text-muted-foreground"),
                stats.sessionsPrev30Days === 0 && "text-muted-foreground",
              )}
            >
              {stats.sessionsPrev30Days > 0
                ? t("sessions.vsPrevious", {
                    arrow: diff > 0 ? "↑" : diff < 0 ? "↓" : "→",
                    diff: Math.abs(diff),
                  })
                : stats.sessionsLast30Days > 0
                  ? t("sessions.noPriorData")
                  : t("sessions.none")}
            </p>
          </CardContent>
        </Card>

        {hasMostPracticed && stats.mostPracticed && (
          <Card className="obsidian-stage col-span-2 lg:col-span-1">
            <CardHeader className="p-3.5 pb-1.5 sm:p-4 sm:pb-2">
              <CardDescription className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--k-primary-light)]">
                <Mic2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                {t("mostPracticed")}
              </CardDescription>
            </CardHeader>
            <CardContent className="p-3.5 pt-0 sm:p-4 sm:pt-0">
              <Link
                to={`/songs/${stats.mostPracticed.songId}`}
                className="text-sm sm:text-[15px] font-semibold tracking-[-0.01em] text-foreground hover:text-[var(--k-primary-light)] hover:underline line-clamp-2"
              >
                {t("mostPracticedValue", {
                  title: stats.mostPracticed.title,
                  artist: stats.mostPracticed.artistName,
                  count: stats.mostPracticed.count,
                })}
              </Link>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Per-Machine Performance Ledger */}
      <Card className="divide-y divide-border px-3.5 sm:px-5">
        {stats.machineStats.map((m) => {
          const avgPct = Math.max(0, Math.min(100, m.averageScore));
          return (
            <div
              key={m.machineType}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 md:grid-cols-[minmax(0,1fr)_160px_minmax(0,1fr)] xl:grid-cols-[minmax(0,1fr)_220px_minmax(0,1fr)] py-3"
            >
              <div className="flex flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-3 min-w-0">
                <MachineBadge type={m.machineType} className="text-[11px] px-2 py-0" />
                <span className="font-mono text-xs tabular-nums text-muted-foreground">
                  {t("reviews:count", { count: m.reviewCount })}
                </span>
              </div>
              <div className="hidden md:flex items-center" aria-hidden="true">
                <div className="h-1.5 w-full rounded-full bg-raised border border-border/60 overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${avgPct}%`, backgroundColor: MACHINES[m.machineType].hex }}
                  />
                </div>
              </div>
              <div className="flex flex-col items-end gap-0.5 sm:flex-row sm:items-baseline sm:justify-end sm:gap-5 font-mono tabular-nums">
                <span className="text-xs text-muted-foreground">
                  {t("stats.average")}{" "}
                  <strong className="text-base sm:text-lg font-semibold text-foreground">
                    {m.averageScore.toFixed(3)}
                  </strong>
                </span>
                <span className="text-xs text-muted-foreground">
                  {t("stats.best", { score: m.bestScore.toFixed(3) })}
                </span>
              </div>
            </div>
          );
        })}
      </Card>

      {/* Recent Takes */}
      <Card>
        <CardHeader>
          <CardTitle as="h2" className="text-base">
            {t("recent.title")}
          </CardTitle>
          <CardDescription>{t("recent.description")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {machinesByUse.map((m) => {
            const count = byMachine.get(m)?.reviewCount ?? 0;
            return (
              <MachineSection
                key={m}
                type={m}
                count={count}
                countLabel={count ? t("reviews:count", { count }) : t("reviews:none")}
              >
                <ReviewsTable
                  filter={{ machineType: m }}
                  readOnly
                  caption={t("reviews:table.caption", { machine: MACHINES[m].label })}
                />
              </MachineSection>
            );
          })}
        </CardContent>
      </Card>

      {/* Common Practice Areas */}
      {stats.commonIssues.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle as="h2" className="text-base">
              {t("issues.title")}
            </CardTitle>
            <CardDescription>{t("issues.description")}</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2.5">
              {stats.commonIssues.map((is) => (
                <li key={is.issue} className="flex items-center gap-3">
                  <span
                    className={cn(
                      "text-[11px] font-medium px-2 py-0.5 rounded-[5px] border w-28 text-center shrink-0 truncate",
                      issueColor(is.issue),
                    )}
                  >
                    {t(`common:issues.${is.issue}`)}
                  </span>
                  <div
                    className="flex-1 bg-raised border border-border/60 rounded-full h-2 overflow-hidden"
                    aria-hidden="true"
                  >
                    <div
                      className="bg-[var(--k-primary)] rounded-full h-full"
                      style={{ width: `${(is.count / maxIssue) * 100}%` }}
                    />
                  </div>
                  <span className="font-mono text-xs text-muted-foreground w-7 text-right tabular-nums">
                    {is.count}
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      )}
      {logDialog}
    </div>
  );
}
