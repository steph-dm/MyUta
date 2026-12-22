import { useTranslation } from "react-i18next";
import { BarChart3, Minus, Star, TrendingDown, TrendingUp } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";

const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/**
 * Average, best and trend. The trend compares the last 3 takes with the 3
 * before them, so it needs 6 takes; with fewer it is not shown as up or down.
 */
export function computeStats(scoresNewestFirst: number[]) {
  const recent = scoresNewestFirst.slice(0, 3);
  const before = scoresNewestFirst.slice(3, 6);
  const trend = before.length === 3 ? avg(recent) - avg(before) : null;
  return {
    average: avg(scoresNewestFirst),
    best: Math.max(...scoresNewestFirst),
    recent: avg(recent),
    trend,
  };
}

export default function MachineStatsGrid({ scores, accent }: { scores: number[]; accent: string }) {
  const { t } = useTranslation("songs");
  if (scores.length === 0) return null;
  const s = computeStats(scores);
  const TrendIcon = s.trend === null ? Minus : s.trend >= 0 ? TrendingUp : TrendingDown;
  const cells = [
    {
      icon: <BarChart3 className={`h-5 w-5 ${accent}`} aria-hidden="true" />,
      label: t("detail.average"),
      value: s.average.toFixed(3),
    },
    {
      icon: <Star className="h-4 w-4 text-[var(--k-learn)]" aria-hidden="true" />,
      label: t("detail.best"),
      value: s.best.toFixed(3),
    },
    {
      icon: (
        <TrendIcon
          className={`h-4 w-4 ${s.trend === null ? "text-muted-foreground" : s.trend >= 0 ? "text-[var(--k-known-text)]" : "text-[var(--k-danger-light)]"}`}
          aria-hidden="true"
        />
      ),
      label: t("detail.trend"),
      value: s.recent.toFixed(3),
      hint: s.trend === null ? t("detail.trendNeedsData") : t("detail.trendHint"),
    },
  ];
  return (
    <div className="grid grid-cols-3 gap-2 sm:gap-3">
      {cells.map((c) => (
        <Card key={c.label} className="bg-raised/60">
          <CardContent
            className="p-3 sm:p-3.5 flex flex-col sm:flex-row items-center sm:items-start gap-1.5 sm:gap-2.5 text-center sm:text-left"
            title={c.hint}
          >
            <div className="mt-0.5 shrink-0">{c.icon}</div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.05em] text-muted-foreground">
                {c.label}
              </p>
              <p className="font-mono text-base sm:text-2xl font-semibold tabular-nums tracking-[-0.02em]">
                {c.value}
              </p>
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
