import { memo } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Pencil } from "lucide-react";
import type { SongSummaryFragment } from "@/gql/graphql";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { FavoriteButton, GenreBadges, PlayButton } from "@/components/shared";

interface Props {
  song: SongSummaryFragment;
  onFavorite: (id: string, favorite: boolean) => void;
  onEdit: (song: SongSummaryFragment) => void;
}

function SongCard({ song, onFavorite, onEdit }: Props) {
  const { t } = useTranslation("songs");
  return (
    <Card className="flex flex-col gap-3 p-4 transition-colors hover:border-[var(--k-border-strong)]">
      <div className="flex flex-wrap items-start gap-2">
        <CardHeader className="min-w-0 flex-1 basis-36 p-0 pt-0.5 [overflow-wrap:anywhere]">
          <CardTitle className="text-base leading-snug tracking-[-0.015em]">
            <Link
              to={`/songs/${song.id}`}
              className="hover:text-[var(--k-primary-light)] hover:underline"
            >
              {song.title}
            </Link>
          </CardTitle>
          <CardDescription className="text-xs">
            <Link
              to={`/artists/${song.artist.id}`}
              className="hover:text-foreground hover:underline"
            >
              {song.artist.name}
            </Link>
            {" · "}
            <span className="font-mono tabular-nums">
              {t("card.reviews", { count: song.reviewCount })}
            </span>
          </CardDescription>
        </CardHeader>
        <div className="ml-auto flex shrink-0 gap-1">
          <PlayButton
            track={{ url: song.youtubeUrl, title: song.title, artist: song.artist.name }}
          />
          <FavoriteButton active={song.isFavorite} onToggle={(f) => onFavorite(song.id, f)} />
          <Button
            variant="outline"
            size="sm"
            className="h-8 w-8 p-0"
            onClick={() => onEdit(song)}
            aria-label={t("card.edit")}
            title={t("card.edit")}
          >
            <Pencil className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>
      {song.genres.length > 0 && (
        <CardContent className="p-0">
          <GenreBadges genres={song.genres} />
        </CardContent>
      )}
    </Card>
  );
}

export default memo(SongCard);
