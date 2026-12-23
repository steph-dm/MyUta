import { lazy, Suspense, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@apollo/client";
import { useTranslation } from "react-i18next";
import { ArrowLeft, ExternalLink, Music, Pencil, Plus, Trash2 } from "lucide-react";
import { SONG } from "@/graphql/library";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  EmptyState,
  ErrorBoundary,
  ErrorState,
  FavoriteButton,
  GenreBadges,
  MachineSection,
  PageSkeleton,
  PlayButton,
} from "@/components/shared";
import EditSongDialog from "@/components/songs/EditSongDialog";
import DeleteSongDialog from "@/components/songs/DeleteSongDialog";
import GoalEditor from "@/components/songs/GoalEditor";
import MachineStatsGrid from "@/components/songs/MachineStatsGrid";
import ReviewsTable from "@/components/reviews/ReviewsTable";
import { useFavorite } from "@/hooks/useFavorite";
import { groupByMachine } from "@/lib/machines";
import { lyricVocabUrl } from "@/lib/songPolish";

const LogReviewDialog = lazy(() => import("@/components/reviews/LogReviewDialog"));
const ScoreChart = lazy(() =>
  import("@/components/songs/Charts").then((m) => ({ default: m.ScoreChart })),
);
const BreakdownChart = lazy(() =>
  import("@/components/songs/Charts").then((m) => ({ default: m.BreakdownChart })),
);

export default function SongDetail() {
  const { t } = useTranslation("songs");
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const favorite = useFavorite();
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [logMounted, setLogMounted] = useState(false);
  const openLog = () => {
    setLogMounted(true);
    setLogOpen(true);
  };
  const { data, loading, error, refetch } = useQuery(SONG, { variables: { id } });

  if (loading && !data) return <PageSkeleton />;
  if (error && !data) return <ErrorState onRetry={() => void refetch()} />;
  const song = data?.song;
  if (!song)
    return (
      <EmptyState
        icon={Music}
        title={t("detail.notFound")}
        action={
          <Button asChild variant="outline">
            <Link to="/songs">{t("detail.back")}</Link>
          </Button>
        }
      />
    );

  const groups = groupByMachine(song.reviews);
  const goals = new Map(song.goals.map((g) => [g.machineType, g]));
  const vocabHref = lyricVocabUrl(song.title);

  return (
    <div className="space-y-6">
      <Button variant="ghost" size="sm" asChild className="gap-1 -ml-2 print:hidden">
        <Link to="/songs">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" /> {t("detail.back")}
        </Link>
      </Button>
      <Card className="obsidian-stage overflow-hidden">
        <div className="k-beam" aria-hidden="true" />
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-2xl font-semibold tracking-[-0.025em] [overflow-wrap:anywhere]">
                {song.title}
              </h1>
              <Link
                to={`/artists/${song.artist.id}`}
                className="text-sm text-muted-foreground [overflow-wrap:anywhere] hover:text-[var(--k-primary-light)] hover:underline"
              >
                {song.artist.name}
              </Link>
              <div className="mt-2.5">
                <GenreBadges genres={song.genres} />
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <PlayButton
                track={{ url: song.youtubeUrl, title: song.title, artist: song.artist.name }}
                className="h-9 w-9"
              />
              <FavoriteButton
                active={song.isFavorite}
                onToggle={(f) => favorite.song(song.id, f)}
                className="h-9 w-9"
              />
              <Button
                variant="outline"
                size="sm"
                className="h-9 gap-1.5"
                onClick={() => setEditing(true)}
              >
                <Pencil className="h-4 w-4" aria-hidden="true" /> {t("card.edit")}
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-9 gap-1.5 text-[var(--k-danger-light)] hover:border-[var(--k-danger-ring)] hover:bg-[var(--k-danger-bg)]"
                onClick={() => setDeleting(true)}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" /> {t("delete.button")}
              </Button>
              <Button size="sm" className="h-9 gap-1.5" onClick={openLog}>
                <Plus className="h-4 w-4" aria-hidden="true" /> {t("detail.add")}
              </Button>
              {vocabHref && (
                <Button variant="outline" size="sm" className="h-9 gap-1.5 print:hidden" asChild>
                  <a href={vocabHref} target="_blank" rel="noopener noreferrer">
                    {t("detail.lyricVocab")}
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                </Button>
              )}
            </div>
          </div>
        </CardHeader>
      </Card>

      {song.reviews.length === 0 ? (
        <EmptyState icon={Music} title={t("detail.noTakes")} />
      ) : (
        groups.map(({ type, meta, items }) => (
          <MachineSection
            key={type}
            type={type}
            count={items.length}
            countLabel={
              items.length ? t("card.reviews", { count: items.length }) : t("reviews:none")
            }
            headingAs="h2"
          >
            <div className="space-y-4">
              <GoalEditor
                key={song.id} // another song starts with its own number and no old error
                songId={song.id}
                machine={type}
                goal={goals.get(type)}
                lastPerformedOn={items.reduce<string | undefined>(
                  (max, r) => (!max || r.date > max ? r.date : max),
                  undefined,
                )}
              />
              {items.length > 0 && (
                <>
                  <MachineStatsGrid
                    scores={[...items]
                      .sort(
                        (a, b) =>
                          b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt),
                      )
                      .map((r) => r.score)}
                    accent={meta.accent}
                  />
                  <ErrorBoundary compact>
                    <Suspense fallback={<Skeleton className="h-[300px] w-full" />}>
                      <Card>
                        <CardHeader>
                          <CardTitle as="h3" className="text-base">
                            {t("detail.timeline")}
                          </CardTitle>
                        </CardHeader>
                        <CardContent>
                          <ScoreChart machine={type} reviews={items} />
                        </CardContent>
                      </Card>
                      {items.some((r) => r.details) && (
                        <Card>
                          <CardHeader>
                            <CardTitle as="h3" className="text-base">
                              {t("detail.breakdown")}
                            </CardTitle>
                          </CardHeader>
                          <CardContent>
                            <BreakdownChart machine={type} reviews={items} />
                          </CardContent>
                        </Card>
                      )}
                    </Suspense>
                  </ErrorBoundary>
                  <ReviewsTable
                    filter={{ songId: song.id, machineType: type }}
                    hideSong
                    caption={t("detail.history")}
                  />
                </>
              )}
            </div>
          </MachineSection>
        ))
      )}
      {editing && <EditSongDialog song={song} onClose={() => setEditing(false)} />}
      <DeleteSongDialog
        song={deleting ? song : null}
        onClose={() => setDeleting(false)}
        onDeleted={() => navigate("/songs", { replace: true })}
      />
      {logMounted && (
        <Suspense fallback={null}>
          <LogReviewDialog
            open={logOpen}
            onOpenChange={setLogOpen}
            preset={{
              artist: { id: song.artist.id, name: song.artist.name },
              song: {
                id: song.id,
                title: song.title,
                genres: song.genres,
                youtubeUrl: song.youtubeUrl,
              },
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
