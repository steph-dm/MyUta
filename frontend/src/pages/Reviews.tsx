import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "@/lib/toast";
import { useQuery } from "@apollo/client";
import { useTranslation } from "react-i18next";
import { ListMusic, Plus } from "lucide-react";
import { DASHBOARD } from "@/graphql/reviews";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorState, ListSkeleton, MachineSection } from "@/components/shared";
import ReviewsTable from "@/components/reviews/ReviewsTable";
import { MACHINES, MACHINE_TYPES } from "@/lib/machines";
import { shareProblem, takeSharedImage } from "@/lib/shareTarget";

const LogReviewDialog = lazy(() => import("@/components/reviews/LogReviewDialog"));

export default function Reviews() {
  const { t } = useTranslation("reviews");
  const [logOpen, setLogOpen] = useState(false);
  const [logMounted, setLogMounted] = useState(false);
  const openLog = () => {
    setLogMounted(true);
    setLogOpen(true);
  };
  const [sharedImage, setSharedImage] = useState<File | null>(null);
  const [params, setParams] = useSearchParams();
  const shareParam = params.get("share");
  const handledShare = useRef<string | null>(null);
  const { data, loading, error, refetch } = useQuery(DASHBOARD);

  // Opened from the Android Share menu (see public/sw.js): attach the shared photo to
  // "Log a take". The parameter is removed so reloading does not repeat it.
  useEffect(() => {
    if (!shareParam || handledShare.current === shareParam) return;
    handledShare.current = shareParam;
    const clear = () =>
      setParams(
        (p) => {
          p.delete("share");
          return p;
        },
        { replace: true },
      );
    const problem = shareProblem(shareParam);
    if (problem) {
      toast.error(t(`share.${problem}`));
      clear();
      return;
    }
    takeSharedImage(shareParam)
      .then((file) => {
        if (!file) {
          toast.error(t("share.expired"));
          return;
        }
        setSharedImage(file);
        setLogMounted(true);
        setLogOpen(true);
      })
      .catch(() => toast.error(t("share.error")))
      .finally(clear);
  }, [shareParam, setParams, t]);
  const counts = new Map(
    (data?.dashboardStats.machineStats ?? []).map((m) => [m.machineType, m.reviewCount]),
  );
  const total = data?.dashboardStats.totalReviews;
  const machines = [...MACHINE_TYPES].sort((a, b) => (counts.get(b) ?? 0) - (counts.get(a) ?? 0));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.025em]">{t("title")}</h1>
          <p className="mt-0.5 font-mono text-xs tabular-nums text-muted-foreground">
            {total !== undefined ? t("count", { count: total }) : t("description")}
          </p>
        </div>
        <Button onClick={openLog} className="gap-1.5">
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t("add")}
        </Button>
      </div>
      {error && !data ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : loading && !data ? (
        <ListSkeleton rows={3} />
      ) : total === 0 ? (
        <EmptyState
          icon={ListMusic}
          title={t("table.empty")}
          description={t("description")}
          action={
            <Button onClick={openLog} className="gap-1.5">
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t("add")}
            </Button>
          }
        />
      ) : (
        <div className="space-y-3">
          {machines.map((m) => {
            const count = counts.get(m) ?? 0;
            return (
              <MachineSection
                key={m}
                type={m}
                count={count}
                countLabel={count ? t("count", { count }) : t("none")}
                headingAs="h2"
              >
                <ReviewsTable
                  filter={{ machineType: m }}
                  caption={t("table.caption", { machine: MACHINES[m].label })}
                />
              </MachineSection>
            );
          })}
        </div>
      )}
      {logMounted && (
        <Suspense fallback={null}>
          <LogReviewDialog
            open={logOpen}
            onOpenChange={(o) => {
              setLogOpen(o);
              if (!o) setSharedImage(null);
            }}
            initialImage={sharedImage}
          />
        </Suspense>
      )}
    </div>
  );
}
