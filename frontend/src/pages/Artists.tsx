import { lazy, Suspense, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@apollo/client";
import { useTranslation } from "react-i18next";
import { Heart, Mic2, Pencil, Plus, Search } from "lucide-react";
import { ARTISTS } from "@/graphql/library";
import type { ArtistSort } from "@/gql/graphql";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  EmptyState,
  ErrorState,
  FavoriteButton,
  ListSkeleton,
  Pagination,
} from "@/components/shared";
import { EditArtistDialog } from "@/components/artists/ArtistDialogs";
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import { useFavorite } from "@/hooks/useFavorite";
import { PAGE_SIZES } from "@/lib/utils";

const LogReviewDialog = lazy(() => import("@/components/reviews/LogReviewDialog"));

const SORTS: { value: ArtistSort; key: string }[] = [
  { value: "NAME_ASC", key: "common:sort.aToZ" },
  { value: "NAME_DESC", key: "common:sort.zToA" },
];

export default function Artists() {
  const { t } = useTranslation("artists");
  const [search, setSearch] = useState("");
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [sort, setSort] = useState<ArtistSort>("NAME_ASC");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(PAGE_SIZES[2]);
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [logOpen, setLogOpen] = useState(false);
  const [logMounted, setLogMounted] = useState(false);
  const openLog = () => {
    setLogMounted(true);
    setLogOpen(true);
  };
  const deferred = useDebouncedValue(search);
  const favorite = useFavorite();
  const {
    data: fresh,
    previousData,
    loading,
    error,
    refetch,
  } = useQuery(ARTISTS, {
    variables: {
      filter: { search: deferred.trim() || null, favoritesOnly },
      sort,
      limit: pageSize,
      offset: (page - 1) * pageSize,
    },
  });
  // Keep the current cards on screen while the next page or search loads.
  const held = loading && previousData?.artists.items.length ? previousData : undefined;
  const data = fresh ?? held;
  const items = data?.artists.items ?? [];
  const total = data?.artists.totalCount ?? 0;
  // A search or delete can leave us past the last page: step back.
  const lastPage = Math.max(1, Math.ceil(total / pageSize));
  if (fresh && page > lastPage) setPage(lastPage);
  const filtered = !!(deferred.trim() || favoritesOnly);
  const clearFilters = () => {
    setSearch("");
    setFavoritesOnly(false);
    setPage(1);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-[-0.025em]">{t("title")}</h1>
          {data && (
            <p className="mt-0.5 font-mono text-xs tabular-nums text-muted-foreground">
              {t("catalog", { count: total })}
            </p>
          )}
        </div>
        <Button onClick={openLog} className="gap-1.5">
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t("reviews:add")}
        </Button>
      </div>
      <div className="flex flex-col sm:flex-row gap-2 rounded-lg border border-border bg-raised/60 p-2 print:hidden">
        <div className="relative flex-1 min-w-0">
          <Search
            className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            type="search"
            aria-label={t("search")}
            placeholder={t("search")}
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="pl-8 h-9"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant={favoritesOnly ? "selected" : "outline"}
            size="sm"
            className="h-9 gap-1"
            aria-pressed={favoritesOnly}
            onClick={() => {
              setFavoritesOnly(!favoritesOnly);
              setPage(1);
            }}
          >
            <Heart className="h-4 w-4" aria-hidden="true" />
            {t("songs:filters.favoritesOnly")}
          </Button>
          <label className="flex items-center">
            <span className="sr-only">{t("common:sort.label")}</span>
            <select
              className="obsidian-select h-9 px-2.5 text-sm"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value as ArtistSort);
                setPage(1);
              }}
            >
              {SORTS.map((s) => (
                <option key={s.value} value={s.value}>
                  {t(s.key)}
                </option>
              ))}
            </select>
          </label>
          {filtered && (
            <Button
              variant="ghost"
              size="sm"
              className="h-9 text-muted-foreground"
              onClick={clearFilters}
            >
              {t("reviews:toolbar.clear")}
            </Button>
          )}
        </div>
      </div>
      {error && !data ? (
        <ErrorState onRetry={() => void refetch()} />
      ) : loading && !data ? (
        <ListSkeleton rows={6} />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Mic2}
          title={filtered ? t("common:empty.noResults") : t("empty.none")}
          description={filtered ? t("common:empty.noResultsDesc") : t("empty.noneDesc")}
          action={
            filtered ? (
              <Button variant="outline" onClick={clearFilters}>
                {t("reviews:toolbar.clear")}
              </Button>
            ) : (
              <Button onClick={openLog} className="gap-1.5">
                <Plus className="h-4 w-4" aria-hidden="true" />
                {t("reviews:add")}
              </Button>
            )
          }
        />
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {items.map((a) => (
            <Card
              key={a.id}
              className="flex flex-wrap items-start gap-2 p-4 transition-colors hover:border-[var(--k-border-strong)]"
            >
              <CardHeader className="min-w-0 flex-1 basis-32 p-0 pt-0.5 [overflow-wrap:anywhere]">
                <CardTitle className="text-base tracking-[-0.015em]">
                  <Link
                    to={`/artists/${a.id}`}
                    className="hover:text-[var(--k-primary-light)] hover:underline"
                  >
                    {a.name}
                  </Link>
                </CardTitle>
                <CardDescription className="font-mono text-xs tabular-nums">
                  {t("card.songs", { count: a.songCount })} ·{" "}
                  {t("reviews:count", { count: a.reviewCount })}
                </CardDescription>
              </CardHeader>
              <div className="ml-auto flex shrink-0 gap-1">
                <FavoriteButton active={a.isFavorite} onToggle={(f) => favorite.artist(a.id, f)} />
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 w-8 p-0"
                  onClick={() => setEditing(a)}
                  aria-label={t("card.edit")}
                  title={t("card.edit")}
                >
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}
      <Pagination
        page={page}
        pageSize={pageSize}
        total={total}
        onPage={setPage}
        onPageSize={(s) => {
          setPageSize(s);
          setPage(1);
        }}
      />
      <EditArtistDialog artist={editing} onClose={() => setEditing(null)} />
      {logMounted && (
        <Suspense fallback={null}>
          <LogReviewDialog open={logOpen} onOpenChange={setLogOpen} />
        </Suspense>
      )}
    </div>
  );
}
