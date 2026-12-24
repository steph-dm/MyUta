import { useState } from "react";
import { GoogleControl, useMethods } from "@/components/auth/Google";
import { Link } from "react-router-dom";
import { useQuery } from "@apollo/client";
import { useTranslation } from "react-i18next";
import { History } from "lucide-react";
import { DASHBOARD, REVIEWS } from "@/graphql/reviews";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import UserAvatar from "@/components/ui/user-avatar";
import { ErrorState, ListSkeleton, MachineBadge, ScoreBadge } from "@/components/shared";
import {
  DeleteAccountCard,
  EmailCard,
  PasswordCard,
  PersonalInfoCard,
  SessionsCard,
} from "@/components/profile/AccountCards";
import DataCard from "@/components/profile/DataCard";
import FavoritesCard from "@/components/profile/FavoritesCard";
import { useAuth } from "@/contexts/AuthContext";
import { formatDay } from "@/lib/dates";
import { intlLocale } from "@/i18n";

export default function Profile() {
  const { t } = useTranslation("profile");
  const { user } = useAuth();
  const { data: stats, error: statsError, refetch: refetchStats } = useQuery(DASHBOARD);
  const {
    data: recent,
    loading,
    error: recentError,
    refetch: refetchRecent,
  } = useQuery(REVIEWS, { variables: { limit: 5 } });
  const [methodsVersion, setMethodsVersion] = useState(0);
  const reloadMethods = () => setMethodsVersion((v) => v + 1);
  const methods = useMethods(user?.id, methodsVersion);
  const googleOnly = methods?.password === false;
  const showSensitive = methods !== undefined && (!googleOnly || !!methods.proof);
  if (!user) return null;
  const s = stats?.dashboardStats;
  const since = new Date(user.createdAt).toLocaleDateString(intlLocale(), {
    year: "numeric",
    month: "long",
  });

  return (
    <div className="space-y-5">
      <Card className="obsidian-stage overflow-hidden">
        <div className="k-beam" aria-hidden="true" />
        <CardContent className="flex flex-col sm:flex-row items-center gap-4 pt-6">
          <UserAvatar name={user.name} email={user.email} size="lg" />
          <div className="text-center sm:text-left min-w-0">
            <h1 className="text-2xl font-semibold tracking-[-0.025em] break-all">{user.name}</h1>
            <p className="text-sm text-muted-foreground break-all">{user.email}</p>
            <p className="mt-1 font-mono text-xs text-muted-foreground">
              {t("memberSince", { date: since })}
            </p>
          </div>
        </CardContent>
      </Card>

      {statsError && !s && <ErrorState onRetry={() => void refetchStats()} />}
      {s && (
        <div
          className={
            s.machineStats.length === 0
              ? "grid grid-cols-2 gap-3"
              : "grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-3"
          }
        >
          <Card>
            <CardHeader className="p-3.5 sm:p-4">
              <CardDescription className="text-[11px] font-semibold uppercase tracking-[0.06em]">
                {t("stats.totalReviews")}
              </CardDescription>
              <CardTitle className="font-mono text-2xl font-semibold tabular-nums">
                {s.totalReviews}
              </CardTitle>
            </CardHeader>
          </Card>
          <Card>
            <CardHeader className="p-3.5 sm:p-4">
              <CardDescription className="text-[11px] font-semibold uppercase tracking-[0.06em]">
                {t("stats.library")}
              </CardDescription>
              <CardTitle className="text-sm font-semibold">
                {t("stats.libraryValue", { songs: s.totalSongs, artists: s.totalArtists })}
              </CardTitle>
            </CardHeader>
          </Card>
          {s.machineStats.map((m) => (
            <Card key={m.machineType}>
              <CardHeader className="p-3.5 sm:p-4">
                <CardDescription className="flex flex-wrap items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.04em]">
                  {t("stats.average")}{" "}
                  <MachineBadge type={m.machineType} className="text-[10px] px-1.5 py-0" />
                </CardDescription>
                <CardTitle className="font-mono text-2xl font-semibold tabular-nums">
                  {m.averageScore.toFixed(3)}
                </CardTitle>
              </CardHeader>
            </Card>
          ))}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle as="h2" className="text-base flex items-center gap-2">
            <History className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
            {t("recent.title")}
          </CardTitle>
          <CardDescription>{t("recent.description")}</CardDescription>
        </CardHeader>
        <CardContent>
          {recentError && !recent ? (
            <ErrorState onRetry={() => void refetchRecent()} />
          ) : loading && !recent ? (
            <ListSkeleton rows={3} />
          ) : (recent?.reviews.items ?? []).length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("recent.none")}</p>
          ) : (
            <ul className="space-y-2">
              {(recent?.reviews.items ?? []).map((r) => (
                <li
                  key={r.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2.5 rounded-lg border border-border bg-raised/60 transition-colors hover:border-[var(--k-border-strong)]"
                >
                  <div className="min-w-0">
                    <Link
                      to={`/songs/${r.song.id}`}
                      className="font-medium text-sm hover:text-[var(--k-primary-light)] hover:underline block truncate min-h-6 leading-6"
                    >
                      {r.song.title}
                    </Link>
                    <p className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-1.5">
                      <span className="truncate">{r.song.artist.name}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums whitespace-nowrap">
                        {formatDay(r.date)}
                      </span>
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <MachineBadge type={r.machineType} className="text-[11px]" />
                    <ScoreBadge
                      score={r.score}
                      machine={r.machineType}
                      personalBest={r.isPersonalBest}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <FavoritesCard />
      <GoogleControl methods={methods} />
      <PersonalInfoCard key={user.id} user={user} />
      {showSensitive && (
        <>
          <EmailCard googleOnly={googleOnly} user={user} onMethodsChange={reloadMethods} />
          <PasswordCard googleOnly={googleOnly} onMethodsChange={reloadMethods} />
        </>
      )}
      <SessionsCard />
      <DataCard />
      {showSensitive && (
        <DeleteAccountCard googleOnly={googleOnly} reviewCount={s?.totalReviews ?? 0} />
      )}
    </div>
  );
}
