import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery } from "@apollo/client";
import { useTranslation } from "react-i18next";
import { toast } from "@/lib/toast";
import { MessageSquareText, Pencil, Share2, Trash2 } from "lucide-react";
import { DELETE_REVIEWS, REVIEW_LISTS, REVIEWS } from "@/graphql/reviews";
import type { ReviewFilter, ReviewWithSongFragment } from "@/gql/graphql";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  ErrorState,
  IssueBadges,
  ListSkeleton,
  Pagination,
  PlayButton,
  ScoreBadge,
} from "@/components/shared";
import ConfirmDialog from "@/components/shared/ConfirmDialog";
import { useAuth } from "@/contexts/AuthContext";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useReviewTableState } from "@/hooks/useReviewTableState";
import { trackEvent } from "@/lib/analytics";
import { formatDay } from "@/lib/dates";
import { errorMessage } from "@/lib/errors";
import { MACHINES } from "@/lib/machines";
import { shareScoreCard } from "@/lib/scoreCard";
import EditReviewDialog from "./EditReviewDialog";
import ReviewsToolbar from "./ReviewsToolbar";

interface Props {
  /** Fixed filter, e.g. one machine or one song. */
  filter?: ReviewFilter;
  /** Read-only list (no selection, edit or delete). */
  readOnly?: boolean;
  /** Hide the song/artist columns (on a song page). */
  hideSong?: boolean;
  caption: string;
}

export default function ReviewsTable({ filter: baseFilter, readOnly, hideSong, caption }: Props) {
  const { t } = useTranslation("reviews");
  const { user } = useAuth();
  // The table needs about 900px beside the sidebar; without the song columns it fits tablets.
  const isDesktop = useMediaQuery(hideSong ? "(min-width: 768px)" : "(min-width: 1280px)");
  const state = useReviewTableState(baseFilter);
  const [editing, setEditing] = useState<ReviewWithSongFragment | null>(null);
  const [deleting, setDeletingRaw] = useState<string[] | null>(null);
  const [deleteError, setDeleteError] = useState<string>();
  const setDeleting = (ids: string[] | null) => {
    setDeletingRaw(ids);
    setDeleteError(undefined);
  };
  const {
    data: fresh,
    previousData,
    loading,
    error,
    refetch,
  } = useQuery(REVIEWS, {
    variables: {
      filter: state.filter,
      sort: state.sort,
      limit: state.pageSize,
      offset: (state.page - 1) * state.pageSize,
    },
  });
  // Keep the current rows on screen while the next page or filter loads.
  const held = loading && previousData?.reviews.items.length ? previousData : undefined;
  const data = fresh ?? held;
  const [deleteReviews, { loading: deletingBusy }] = useMutation(DELETE_REVIEWS, {
    refetchQueries: REVIEW_LISTS,
  });
  const items = useMemo(() => data?.reviews.items ?? [], [data]);
  const total = data?.reviews.totalCount ?? null;

  const { pruneSelection } = state;
  useEffect(() => pruneSelection(items.map((r) => r.id)), [items, pruneSelection]);

  // Going past the last page after deletions: step back.
  const { page, pageSize, setPage } = state;
  useEffect(() => {
    if (total !== null && page > 1 && (page - 1) * pageSize >= total)
      setPage(Math.max(1, Math.ceil(total / pageSize)));
  }, [total, page, pageSize, setPage]);

  const share = (r: ReviewWithSongFragment) => {
    trackEvent({ name: "share_score_card" });
    void shareScoreCard(r, {
      genreLabel: (g) => t(`common:genres.${g}`),
      shareTitle: `${r.song.title} – ${r.score.toFixed(3)}`,
      userName: user?.name,
      userEmail: user?.email,
    });
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setDeleteError(undefined);
    try {
      const { data: d } = await deleteReviews({ variables: { ids: deleting } });
      trackEvent({ name: "delete_reviews" });
      toast.success(t("toast.deleted", { count: d?.deleteReviews ?? deleting.length }));
      state.setSelected(new Set());
      setDeleting(null);
    } catch (e) {
      setDeleteError(errorMessage(e, t));
    }
  };

  const allSelected = items.length > 0 && items.every((r) => state.selected.has(r.id));

  const actions = (r: ReviewWithSongFragment) => (
    <div className="flex items-center gap-1">
      <Button
        variant="outline"
        size="sm"
        className="h-11 w-11 p-0"
        onClick={() => share(r)}
        aria-label={t("common:actions.share")}
        title={t("common:actions.share")}
      >
        <Share2 className="h-4 w-4" aria-hidden="true" />
      </Button>
      {!readOnly && (
        <>
          <Button
            variant="outline"
            size="sm"
            className="h-11 w-11 p-0"
            onClick={() => setEditing(r)}
            aria-label={t("table.edit")}
            title={t("table.edit")}
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-11 w-11 p-0 text-[var(--k-danger-light)] hover:border-[var(--k-danger-ring)] hover:bg-[var(--k-danger-bg)]"
            onClick={() => setDeleting([r.id])}
            aria-label={t("table.delete")}
            title={t("table.delete")}
          >
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          </Button>
        </>
      )}
    </div>
  );

  const notes = (r: ReviewWithSongFragment) =>
    r.notes ? (
      <Popover>
        <PopoverTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            className="h-11 w-11 p-0"
            aria-label={t("table.viewNotes")}
          >
            <MessageSquareText className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-72 text-sm whitespace-pre-wrap" side="top">
          {r.notes}
        </PopoverContent>
      </Popover>
    ) : (
      <span className="text-muted-foreground" aria-hidden="true">
        –
      </span>
    );

  const meta = (r: ReviewWithSongFragment) => (
    <>
      {r.keyChange !== 0 && (
        <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
          {t("fields.keyChange")} {r.keyChange > 0 ? `+${r.keyChange}` : r.keyChange}
        </span>
      )}
      {r.variant && <span className="text-[11px] text-muted-foreground">{r.variant}</span>}
    </>
  );

  return (
    <div className="space-y-4" aria-busy={(loading && !fresh) || undefined}>
      <ReviewsToolbar state={state} total={total} hideSong={hideSong} />
      {!readOnly && state.selected.size > 0 && (
        <Button
          variant="destructive"
          size="sm"
          className="gap-2"
          onClick={() => setDeleting([...state.selected])}
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          {t("table.deleteSelected", { count: state.selected.size })}
        </Button>
      )}
      {error && !data ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : loading && !data ? (
        <ListSkeleton rows={state.pageSize > 10 ? 10 : state.pageSize} />
      ) : items.length === 0 ? (
        <p className="text-center text-muted-foreground py-8">
          {state.hasFilters ? t("table.noMatches") : t("table.empty")}
        </p>
      ) : isDesktop ? (
        <Table>
          <caption className="sr-only">{caption}</caption>
          <TableHeader>
            <TableRow>
              {!readOnly && (
                <TableHead className="w-11 p-0 print:hidden">
                  <label className="flex h-11 w-11 cursor-pointer items-center justify-center">
                    <input
                      type="checkbox"
                      className="block h-4 w-4 cursor-pointer accent-[var(--k-primary)]"
                      checked={allSelected}
                      onChange={() =>
                        state.setSelected(allSelected ? new Set() : new Set(items.map((r) => r.id)))
                      }
                      aria-label={t("table.selectPage")}
                    />
                  </label>
                </TableHead>
              )}
              <TableHead>{t("table.date")}</TableHead>
              {!hideSong && <TableHead>{t("table.song")}</TableHead>}
              <TableHead>{t("table.score")}</TableHead>
              <TableHead>{t("table.issues")}</TableHead>
              <TableHead className="print:hidden">{t("table.notes")}</TableHead>
              {!hideSong && <TableHead className="print:hidden">{t("table.listen")}</TableHead>}
              <TableHead className="print:hidden">{t("table.actions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((r) => (
              <TableRow key={r.id} data-state={state.selected.has(r.id) ? "selected" : undefined}>
                {!readOnly && (
                  <TableCell className="w-11 p-0 print:hidden">
                    <label className="flex h-11 w-11 cursor-pointer items-center justify-center">
                      <input
                        type="checkbox"
                        className="block h-4 w-4 cursor-pointer accent-[var(--k-primary)]"
                        checked={state.selected.has(r.id)}
                        onChange={() => state.toggle(r.id)}
                        aria-label={t("table.select", {
                          song: r.song.title,
                          date: formatDay(r.date),
                        })}
                      />
                    </label>
                  </TableCell>
                )}
                <TableCell className="whitespace-nowrap font-mono text-xs tabular-nums text-muted-foreground">
                  {formatDay(r.date)}
                </TableCell>
                {!hideSong && (
                  <TableCell className="max-w-[280px]">
                    <Link
                      to={`/songs/${r.song.id}`}
                      className="font-medium hover:underline block truncate min-h-6 leading-6"
                    >
                      {r.song.title}
                    </Link>
                    <Link
                      to={`/artists/${r.song.artist.id}`}
                      className="text-xs text-muted-foreground hover:underline block truncate min-h-6 leading-6"
                    >
                      {r.song.artist.name}
                    </Link>
                  </TableCell>
                )}
                <TableCell>
                  <div className="flex flex-col gap-0.5">
                    <ScoreBadge
                      score={r.score}
                      machine={r.machineType}
                      personalBest={r.isPersonalBest}
                    />
                    {meta(r)}
                  </div>
                </TableCell>
                <TableCell>
                  {r.issues.length ? (
                    <IssueBadges issues={r.issues} />
                  ) : (
                    <span className="text-muted-foreground">–</span>
                  )}
                </TableCell>
                <TableCell className="print:hidden">{notes(r)}</TableCell>
                {!hideSong && (
                  <TableCell className="print:hidden">
                    <PlayButton
                      className="h-11 w-11"
                      track={{
                        url: r.song.youtubeUrl,
                        title: r.song.title,
                        artist: r.song.artist.name,
                      }}
                    />
                  </TableCell>
                )}
                <TableCell className="print:hidden">{actions(r)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <ul className="grid gap-2 md:grid-cols-2" aria-label={caption}>
          {items.map((r) => (
            <li
              key={r.id}
              className="flex min-w-0 flex-col justify-between gap-2 rounded-lg border border-border bg-raised/50 p-3 data-[state=selected]:bg-[var(--k-primary-tint)] data-[state=selected]:border-[var(--k-primary-ring)]"
              data-state={state.selected.has(r.id) ? "selected" : undefined}
            >
              <div className="flex items-start gap-3">
                {!readOnly && (
                  // the label extends the 20px box to a 44px target
                  <label className="-m-3 shrink-0 cursor-pointer p-3 print:hidden">
                    <input
                      type="checkbox"
                      className="block h-5 w-5 cursor-pointer accent-[var(--k-primary)]"
                      checked={state.selected.has(r.id)}
                      onChange={() => state.toggle(r.id)}
                      aria-label={t("table.select", {
                        song: r.song.title,
                        date: formatDay(r.date),
                      })}
                    />
                  </label>
                )}
                <div className="min-w-0 flex-1">
                  {!hideSong && (
                    <>
                      <Link
                        to={`/songs/${r.song.id}`}
                        className="font-medium hover:underline block line-clamp-2 break-words min-h-6 leading-snug"
                      >
                        {r.song.title}
                      </Link>
                      <Link
                        to={`/artists/${r.song.artist.id}`}
                        className="text-sm text-muted-foreground hover:underline block truncate min-h-6 leading-6"
                      >
                        {r.song.artist.name}
                      </Link>
                    </>
                  )}
                  <span className="block font-mono text-xs text-muted-foreground tabular-nums">
                    {formatDay(r.date)}
                    {!baseFilter?.machineType && (
                      <>
                        {" · "}
                        <span className={MACHINES[r.machineType].accent}>
                          {MACHINES[r.machineType].label}
                        </span>
                      </>
                    )}
                  </span>
                  {(r.keyChange !== 0 || r.variant) && (
                    <div className="mt-1 flex flex-wrap items-center gap-2">{meta(r)}</div>
                  )}
                  {r.issues.length > 0 && (
                    <div className="mt-2">
                      <IssueBadges issues={r.issues} />
                    </div>
                  )}
                </div>
                <div className="shrink-0">
                  <ScoreBadge
                    score={r.score}
                    machine={r.machineType}
                    personalBest={r.isPersonalBest}
                  />
                </div>
              </div>
              <div className="flex items-center justify-end gap-1 print:hidden">
                {r.notes && notes(r)}
                {!hideSong && (
                  <PlayButton
                    className="h-11 w-11"
                    track={{
                      url: r.song.youtubeUrl,
                      title: r.song.title,
                      artist: r.song.artist.name,
                    }}
                  />
                )}
                {actions(r)}
              </div>
            </li>
          ))}
        </ul>
      )}
      <Pagination
        page={state.page}
        pageSize={state.pageSize}
        total={total ?? 0}
        onPage={state.setPage}
        onPageSize={state.setPageSize}
      />
      <EditReviewDialog
        review={editing}
        song={editing ? { title: editing.song.title, artistName: editing.song.artist.name } : null}
        onClose={() => setEditing(null)}
      />
      <ConfirmDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
        title={t("delete.title", { count: deleting?.length ?? 1 })}
        description={t("delete.description")}
        confirmLabel={deletingBusy ? t("common:actions.deleting") : t("common:actions.delete")}
        destructive
        busy={deletingBusy}
        error={deleteError}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}
