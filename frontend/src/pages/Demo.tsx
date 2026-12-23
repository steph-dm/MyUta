import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ArrowRight, Clock, ExternalLink, Mic2, Sparkles } from "lucide-react";
import type { MachineType } from "@/gql/graphql";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import LanguageSelector from "@/components/shared/LanguageSelector";
import { MachineBadge, ScoreBadge } from "@/components/shared";
import { MACHINES } from "@/lib/machines";
import { lyricVocabUrl, staleBelowGoalDays } from "@/lib/songPolish";

interface DemoSong {
  id: string;
  title: string;
  artist: string;
  machine: MachineType;
  bestScore: number;
  targetScore: number;
  lastDate: string;
  takes: number;
  issue: string;
}

const DEMO_REFERENCE_DATE = new Date("2026-12-22T12:00:00Z");

const DEMO_MACHINES: {
  type: MachineType;
  takes: number;
  average: number;
  best: number;
}[] = [
  { type: "DAM", takes: 14, average: 88.421, best: 93.104 },
  { type: "JOYSOUND", takes: 5, average: 88.742, best: 91.205 },
  { type: "KSTAGE", takes: 7, average: 82.645, best: 87.912 },
];

const DEMO_SONGS: DemoSong[] = [
  {
    id: "demo-1",
    title: "アイドル",
    artist: "YOASOBI",
    machine: "DAM",
    bestScore: 89.412,
    targetScore: 92.0,
    lastDate: "2026-11-12",
    takes: 6,
    issue: "SPEED",
  },
  {
    id: "demo-2",
    title: "唱",
    artist: "Ado",
    machine: "JOYSOUND",
    bestScore: 91.205,
    targetScore: 93.5,
    lastDate: "2026-11-18",
    takes: 5,
    issue: "RHYTHM",
  },
  {
    id: "demo-3",
    title: "白日",
    artist: "King Gnu",
    machine: "KSTAGE",
    bestScore: 87.912,
    targetScore: 85.0,
    lastDate: "2026-12-19",
    takes: 7,
    issue: "RANGE",
  },
  {
    id: "demo-4",
    title: "怪獣の花唄",
    artist: "Vaundy",
    machine: "DAM",
    bestScore: 93.104,
    targetScore: 93.0,
    lastDate: "2026-12-15",
    takes: 8,
    issue: "CHORUS",
  },
];

/** Public read-only guest demo karaoke profile (zero backend or account required). */
export default function Demo() {
  const { t } = useTranslation(["dashboard", "auth", "songs", "common"]);
  const totalTakes = DEMO_MACHINES.reduce((sum, m) => sum + m.takes, 0);

  return (
    <div className="min-h-screen bg-background text-foreground flex flex-col">
      <div className="k-beam fixed inset-x-0 top-0 z-50 pointer-events-none" aria-hidden="true" />
      <header className="sticky top-0 z-30 border-b border-border bg-rail/95 backdrop-blur">
        <div className="max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 py-2.5">
          <Link to="/" className="flex touch:min-h-11 items-center gap-2.5 min-w-0">
            <img src="/favicon.svg" alt="" className="h-7 w-7 shrink-0 rounded-md" />
            <span className="text-base font-semibold tracking-[-0.02em]">
              {t("common:appName")}
            </span>
            <Badge
              variant="outline"
              className="border-[var(--k-primary-ring)] bg-[var(--k-primary-tint)] text-[var(--k-primary-light)] text-[11px]"
            >
              {t("dashboard:demo.badge")}
            </Badge>
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <LanguageSelector />
            <ThemeToggle />
            <Button variant="outline" size="sm" className="min-h-11" asChild>
              <Link to="/login">{t("auth:landing.nav.signIn")}</Link>
            </Button>
            <Button size="sm" className="hidden min-h-11 sm:inline-flex" asChild>
              <Link to="/register">{t("auth:landing.nav.getStarted")}</Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
        <Card className="obsidian-stage overflow-hidden">
          <div className="k-beam" aria-hidden="true" />
          <CardHeader className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.06em] text-[var(--k-primary-light)]">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                {t("dashboard:demo.bannerTitle")}
              </div>
              <h1 className="text-2xl sm:text-3xl font-semibold tracking-[-0.025em]">
                {t("dashboard:demo.title")}
              </h1>
              <p className="text-sm text-muted-foreground max-w-2xl">
                {t("dashboard:demo.subtitle")}
              </p>
            </div>
            <Button size="lg" className="gap-2 min-h-11 shrink-0 print:hidden" asChild>
              <Link to="/register">
                {t("auth:landing.hero.cta")}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          </CardHeader>
        </Card>

        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
          <Card>
            <CardHeader className="p-4">
              <CardDescription className="text-[11px] font-semibold uppercase tracking-[0.06em]">
                {t("dashboard:stats.totalReviews")}
              </CardDescription>
              <CardTitle className="font-mono text-3xl font-semibold tabular-nums">
                {totalTakes}
              </CardTitle>
            </CardHeader>
            <CardContent className="px-4 pb-4 pt-0 text-xs text-muted-foreground">
              {t("dashboard:stats.library", { songs: DEMO_SONGS.length, artists: 4 })}
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="p-4">
              <CardDescription className="text-[11px] font-semibold uppercase tracking-[0.06em]">
                {t("dashboard:sessions.title")}
              </CardDescription>
              <CardTitle className="font-mono text-3xl font-semibold tabular-nums">8</CardTitle>
            </CardHeader>
            <CardContent className="px-4 pb-4 pt-0 text-xs font-mono tabular-nums text-[var(--k-known-text)]">
              {t("dashboard:sessions.vsPrevious", { arrow: "↑", diff: 3 })}
            </CardContent>
          </Card>
          <Card className="col-span-2 lg:col-span-1 obsidian-stage">
            <CardHeader className="p-4">
              <CardDescription className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--k-primary-light)]">
                <Mic2 className="h-3.5 w-3.5" aria-hidden="true" />
                {t("dashboard:mostPracticed")}
              </CardDescription>
              <CardTitle className="text-base font-semibold">
                {t("dashboard:mostPracticedValue", {
                  title: "怪獣の花唄",
                  artist: "Vaundy",
                  count: 8,
                })}
              </CardTitle>
            </CardHeader>
          </Card>
        </div>

        <Card className="divide-y divide-border px-4 sm:px-5">
          {DEMO_MACHINES.map((m) => (
            <div
              key={m.type}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 md:grid-cols-[minmax(0,1fr)_160px_minmax(0,1fr)] xl:grid-cols-[minmax(0,1fr)_220px_minmax(0,1fr)] py-3.5"
            >
              <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                <MachineBadge type={m.type} className="text-[11px] px-2 py-0.5" />
                <span className="font-mono text-xs tabular-nums text-muted-foreground">
                  {t("reviews:count", { count: m.takes })}
                </span>
              </div>
              <div className="hidden md:flex items-center" aria-hidden="true">
                <div className="h-1.5 w-full rounded-full bg-raised border border-border overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{ width: `${m.average}%`, backgroundColor: MACHINES[m.type].hex }}
                  />
                </div>
              </div>
              <div className="flex flex-col items-end sm:flex-row sm:items-baseline sm:justify-end sm:gap-5 font-mono tabular-nums">
                <span className="text-xs text-muted-foreground">
                  {t("dashboard:stats.average")}{" "}
                  <strong className="text-base font-semibold text-foreground">
                    {m.average.toFixed(3)}
                  </strong>
                </span>
                <span className="text-xs text-muted-foreground">
                  {t("dashboard:stats.best", { score: m.best.toFixed(3) })}
                </span>
              </div>
            </div>
          ))}
        </Card>

        <Card>
          <CardHeader>
            <CardTitle as="h2" className="text-base">
              {t("dashboard:demo.repertoireTitle")}
            </CardTitle>
            <CardDescription>{t("dashboard:demo.repertoireDesc")}</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2.5">
              {DEMO_SONGS.map((song) => {
                const achieved = song.bestScore >= song.targetScore;
                const staleDays = staleBelowGoalDays(
                  { achieved },
                  [{ machineType: song.machine, date: song.lastDate }],
                  song.machine,
                  DEMO_REFERENCE_DATE,
                );
                const vocabHref = lyricVocabUrl(song.title);
                return (
                  <li
                    key={song.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-border bg-raised/60 p-3.5"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-sm">{song.title}</span>
                        <span className="text-xs text-muted-foreground">{song.artist}</span>
                        <MachineBadge type={song.machine} className="text-[10px] px-1.5 py-0" />
                        {staleDays !== null && (
                          <Badge
                            variant="outline"
                            className="gap-1 border-[var(--k-learn-ring)] bg-[var(--k-learn-wash)] text-[var(--k-learn)] text-[11px] font-mono tabular-nums"
                          >
                            <Clock className="h-3 w-3" aria-hidden="true" />
                            {t("songs:goal.revisit", { days: staleDays })}
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs font-mono tabular-nums text-muted-foreground">
                        {t("songs:goal.progress", {
                          best: song.bestScore.toFixed(3),
                          target: song.targetScore.toFixed(3),
                        })}{" "}
                        · {t(`common:issues.${song.issue}`)} · {song.lastDate}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <ScoreBadge
                        score={song.bestScore}
                        machine={song.machine}
                        personalBest={achieved}
                      />
                      {vocabHref && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="min-h-11 gap-1.5 print:hidden"
                          asChild
                        >
                          <a href={vocabHref} target="_blank" rel="noopener noreferrer">
                            {t("songs:detail.lyricVocab")}
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          </a>
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
