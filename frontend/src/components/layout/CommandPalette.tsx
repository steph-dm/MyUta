import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useLazyQuery } from "@apollo/client";
import { useTranslation } from "react-i18next";
import {
  Languages,
  LayoutDashboard,
  ListMusic,
  Mic2,
  Moon,
  Music,
  Plus,
  Sun,
  User,
  X,
} from "lucide-react";
import { ARTISTS, SONGS } from "@/graphql/library";
import type { ArtistsQuery, SongsQuery } from "@/gql/graphql";
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "@/components/ui/command";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { useTheme } from "@/contexts/ThemeContext";
import { useLanguageSwitch } from "@/hooks/useLanguageSwitch";
import { OWN_MESSAGE } from "@/lib/apollo";
import { matches } from "@/lib/text";
import { cn } from "@/lib/utils";

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onLogTake: () => void;
}

interface RemoteResults {
  query: string;
  songs: SongsQuery["songs"]["items"];
  artists: ArtistsQuery["artists"]["items"];
  songsDone: boolean;
  artistsDone: boolean;
  songsError: boolean;
  artistsError: boolean;
}

const EMPTY_REMOTE: RemoteResults = {
  query: "",
  songs: [],
  artists: [],
  songsDone: false,
  artistsDone: false,
  songsError: false,
  artistsError: false,
};

export default function CommandPalette({ open, onOpenChange, onLogTake }: CommandPaletteProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { theme, toggleTheme } = useTheme();
  const { current: currentLang, setLanguage } = useLanguageSwitch();
  const [query, setQuery] = useState("");
  const [remote, setRemote] = useState<RemoteResults>(EMPTY_REMOTE);
  const [wasOpen, setWasOpen] = useState(open);
  // the palette says itself when the search failed
  const search = { fetchPolicy: "network-only", context: OWN_MESSAGE } as const;
  const [searchSongs] = useLazyQuery(SONGS, search);
  const [searchArtists] = useLazyQuery(ARTISTS, search);

  // Reset even when closed externally via the open prop (e.g. Ctrl+K toggle in AppLayout).
  if (wasOpen !== open) {
    setWasOpen(open);
    if (!open) {
      setQuery("");
      setRemote(EMPTY_REMOTE);
    }
  }

  const trimmed = query.trim();

  useEffect(() => {
    if (!open || trimmed.length < 1) return;
    let cancelled = false;
    const handle = window.setTimeout(() => {
      void searchSongs({ variables: { filter: { search: trimmed }, limit: 6, offset: 0 } })
        .then((res) => {
          if (cancelled) return;
          setRemote((prev) => ({
            ...(prev.query === trimmed ? prev : { ...EMPTY_REMOTE, query: trimmed }),
            songs: res.error ? [] : (res.data?.songs.items ?? []),
            songsDone: true,
            songsError: Boolean(res.error),
          }));
        })
        .catch(() => {
          if (cancelled) return;
          setRemote((prev) => ({
            ...(prev.query === trimmed ? prev : { ...EMPTY_REMOTE, query: trimmed }),
            songs: [],
            songsDone: true,
            songsError: true,
          }));
        });
      void searchArtists({ variables: { filter: { search: trimmed }, limit: 5, offset: 0 } })
        .then((res) => {
          if (cancelled) return;
          setRemote((prev) => ({
            ...(prev.query === trimmed ? prev : { ...EMPTY_REMOTE, query: trimmed }),
            artists: res.error ? [] : (res.data?.artists.items ?? []),
            artistsDone: true,
            artistsError: Boolean(res.error),
          }));
        })
        .catch(() => {
          if (cancelled) return;
          setRemote((prev) => ({
            ...(prev.query === trimmed ? prev : { ...EMPTY_REMOTE, query: trimmed }),
            artists: [],
            artistsDone: true,
            artistsError: true,
          }));
        });
    }, 140);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [open, trimmed, searchSongs, searchArtists]);

  const reset = () => {
    setQuery("");
    setRemote(EMPTY_REMOTE);
  };

  const handleQueryChange = (next: string) => {
    setQuery(next);
    if (!next.trim()) setRemote(EMPTY_REMOTE);
  };

  const run = (fn: () => void) => {
    onOpenChange(false);
    reset();
    fn();
  };

  const nextLang = currentLang === "ja" ? "en" : "ja";
  const nextLangLabel = t(`languages.${nextLang}`);
  const currentRemote = trimmed.length > 0 && remote.query === trimmed ? remote : null;
  const songs = currentRemote?.songs ?? [];
  const artists = currentRemote?.artists ?? [];
  const searching =
    trimmed.length > 0 &&
    (!currentRemote || !currentRemote.songsDone || !currentRemote.artistsDone);
  const searchFailed = Boolean(
    currentRemote &&
    currentRemote.songsDone &&
    currentRemote.artistsDone &&
    (currentRemote.songsError || currentRemote.artistsError),
  );
  const match = (label: string) => !trimmed || matches(label, trimmed);

  const actionItems = [
    {
      key: "log",
      label: t("command.logTake"),
      icon: <Plus className="text-[var(--k-primary-light)]" aria-hidden="true" />,
      shortcut: "N",
      onSelect: () => run(onLogTake),
    },
    {
      key: "theme",
      label: t("command.toggleTheme"),
      icon:
        theme === "dark" ? (
          <Sun className="text-[var(--k-learn)]" aria-hidden="true" />
        ) : (
          <Moon className="text-[var(--k-primary-light)]" aria-hidden="true" />
        ),
      onSelect: () => run(toggleTheme),
    },
    {
      key: "lang",
      label: t("command.switchLanguage", { lang: nextLangLabel }),
      icon: <Languages className="text-muted-foreground" aria-hidden="true" />,
      onSelect: () => run(() => setLanguage(nextLang)),
    },
  ].filter((item) => match(item.label));

  const navItems = [
    { key: "dashboard", label: t("nav.dashboard"), to: "/dashboard", icon: LayoutDashboard },
    { key: "reviews", label: t("nav.reviews"), to: "/reviews", icon: ListMusic },
    { key: "songs", label: t("nav.songs"), to: "/songs", icon: Music },
    { key: "artists", label: t("nav.artists"), to: "/artists", icon: Mic2 },
    { key: "profile", label: t("nav.profile"), to: "/profile", icon: User },
  ].filter((item) => match(item.label));

  const hasResults =
    songs.length > 0 || artists.length > 0 || actionItems.length > 0 || navItems.length > 0;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) reset();
      }}
    >
      <DialogContent className="overflow-hidden p-0 sm:max-w-[540px]" hideClose>
        <DialogTitle className="sr-only">{t("command.open")}</DialogTitle>
        <DialogDescription className="sr-only">{t("command.placeholder")}</DialogDescription>
        <Command
          label={t("command.open")}
          shouldFilter={false}
          className="[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-[0.06em] [&_[cmdk-group-heading]]:text-muted-foreground [&_[cmdk-group]]:px-2 [&_[cmdk-group]]:py-1 [&_[cmdk-group]+[cmdk-group]]:mt-1 [&_[cmdk-group]+[cmdk-group]]:border-t [&_[cmdk-group]+[cmdk-group]]:border-border [&_[cmdk-group]+[cmdk-group]]:pt-1.5 [&_[cmdk-input]]:h-11 [&_[cmdk-item]]:px-2.5 [&_[cmdk-item]]:py-2"
        >
          <div className="flex items-center border-b border-border pr-2 [&_[cmdk-input-wrapper]]:min-w-0 [&_[cmdk-input-wrapper]]:flex-1 [&_[cmdk-input-wrapper]]:border-b-0">
            <CommandInput
              value={query}
              onValueChange={handleQueryChange}
              placeholder={t("command.placeholder")}
            />
            <DialogClose className="inline-flex h-7 w-7 touch:h-11 touch:w-11 shrink-0 items-center justify-center rounded-md border border-transparent text-muted-foreground transition-colors hover:border-border hover:bg-raised hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <X className="h-4 w-4" aria-hidden="true" />
              <span className="sr-only">{t("actions.close")}</span>
            </DialogClose>
          </div>
          <CommandList label={t("command.open")} className="max-h-[360px]">
            {songs.length > 0 && (
              <CommandGroup heading={t("command.songs")}>
                {songs.map((s) => (
                  <CommandItem
                    key={s.id}
                    value={`song-${s.id}`}
                    onSelect={() => run(() => navigate(`/songs/${s.id}`))}
                  >
                    <Music className="text-[var(--k-primary-light)]" aria-hidden="true" />
                    <span className="truncate font-medium">{s.title}</span>
                    <span className="ml-auto truncate text-xs text-muted-foreground">
                      {s.artist.name}
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}

            {artists.length > 0 && (
              <CommandGroup heading={t("command.artists")}>
                {artists.map((a) => (
                  <CommandItem
                    key={a.id}
                    value={`artist-${a.id}`}
                    onSelect={() => run(() => navigate(`/artists/${a.id}`))}
                  >
                    <Mic2 className="text-[var(--k-learn)]" aria-hidden="true" />
                    <span className="truncate font-medium">{a.name}</span>
                    <span className="ml-auto font-mono text-xs tabular-nums text-muted-foreground">
                      {a.songCount}
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}

            {actionItems.length > 0 && (
              <CommandGroup heading={t("command.actions")}>
                {actionItems.map((item) => (
                  <CommandItem key={item.key} value={`act-${item.key}`} onSelect={item.onSelect}>
                    {item.icon}
                    <span>{item.label}</span>
                    {item.shortcut && (
                      <CommandShortcut>
                        <span className="obsidian-kbd">{item.shortcut}</span>
                      </CommandShortcut>
                    )}
                  </CommandItem>
                ))}
              </CommandGroup>
            )}

            {navItems.length > 0 && (
              <CommandGroup heading={t("command.navigation")}>
                {navItems.map(({ key, label, to, icon: Icon }) => (
                  <CommandItem
                    key={key}
                    value={`nav-${key}`}
                    onSelect={() => run(() => navigate(to))}
                  >
                    <Icon className="text-muted-foreground" aria-hidden="true" />
                    <span>{label}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>
          {/* a failed search is said even when pages or commands match */}
          {(!hasResults || (!searching && searchFailed)) && (
            <div
              role="status"
              className={cn(
                "text-center text-sm",
                hasResults ? "border-t border-border py-2.5" : "py-6",
                !searching && searchFailed
                  ? "text-[var(--k-danger-light)]"
                  : "text-muted-foreground",
              )}
            >
              {searching
                ? t("command.searching")
                : searchFailed
                  ? t("errors.loadFailed")
                  : t("empty.noResults")}
            </div>
          )}
        </Command>
      </DialogContent>
    </Dialog>
  );
}
