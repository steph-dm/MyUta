/* Small shared components used across pages. */
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsUpDown,
  Heart,
  Pause,
  Play,
  Trophy,
  X,
} from "lucide-react";
import type { Genre, Issue, MachineType } from "@/gql/graphql";
import { Badge, badgeVariants } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { GENRES, ISSUES, genreColor, issueColor } from "@/lib/constants";
import { BAND_BADGE, MACHINES, MACHINE_TYPES, scoreBand } from "@/lib/machines";
import { cn, PAGE_SIZES } from "@/lib/utils";
import { usePlayer } from "@/contexts/PlayerContext";
import { intlLocale } from "@/i18n";
import { videoId } from "@/lib/youtube";

export {
  EmptyState,
  ErrorBoundary,
  ErrorState,
  FieldError,
  ListSkeleton,
  PageSkeleton,
} from "./chrome";

// --- badges --------------------------------------------------------------------------------------

export function MachineBadge({ type, className }: { type: MachineType; className?: string }) {
  return (
    <Badge
      variant="outline"
      className={cn(
        "font-mono text-[11px] font-semibold tracking-[0.02em]",
        MACHINES[type].badge,
        className,
      )}
    >
      {MACHINES[type].label}
    </Badge>
  );
}

export function ScoreBadge({
  score,
  machine,
  personalBest,
}: {
  score: number;
  machine: MachineType;
  personalBest?: boolean;
}) {
  const { t } = useTranslation("reviews");
  return (
    <span className="inline-flex items-center gap-1.5">
      <Badge
        variant="outline"
        className={cn(
          "font-mono tabular-nums font-semibold",
          BAND_BADGE[scoreBand(score, machine)],
        )}
      >
        {score.toFixed(3)}
      </Badge>
      {personalBest && (
        <span title={t("personalBest")} className="inline-flex items-center text-[var(--k-learn)]">
          <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="sr-only">{t("personalBest")}</span>
        </span>
      )}
    </span>
  );
}

export function GenreBadges({ genres }: { genres: readonly Genre[] }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-wrap gap-1">
      {genres.map((g) => (
        <Badge key={g} variant="outline" className={cn("text-[11px] rounded-[5px]", genreColor(g))}>
          {t(`genres.${g}`)}
        </Badge>
      ))}
    </div>
  );
}

export function IssueBadges({ issues }: { issues: readonly Issue[] }) {
  const { t } = useTranslation();
  const sorted = [...issues].sort((a, b) =>
    t(`issues.${a}`).localeCompare(t(`issues.${b}`), intlLocale()),
  );
  return (
    <div className="flex flex-wrap gap-1">
      {sorted.map((i) => (
        <Badge key={i} variant="outline" className={cn("text-[11px] rounded-[5px]", issueColor(i))}>
          {t(`issues.${i}`)}
        </Badge>
      ))}
    </div>
  );
}

// --- pickers -------------------------------------------------------------------------------------

interface MultiPickerProps<T extends string> {
  id?: string;
  values: readonly T[];
  options: readonly T[];
  onChange: (values: T[]) => void;
  label: (v: T) => string;
  color: (v: T) => string;
  placeholder: string;
  selectedLabel: (count: number) => string;
  searchPlaceholder: string;
  emptyText: string;
  invalid?: boolean;
  describedBy?: string;
}

/** Multi-select with search; selected values are shown as removable badges. */
export function MultiPicker<T extends string>(p: MultiPickerProps<T>) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const toggle = (v: T) =>
    p.onChange(p.values.includes(v) ? p.values.filter((x) => x !== v) : [...p.values, v]);
  const sorted = [...p.options].sort((a, b) => p.label(a).localeCompare(p.label(b), intlLocale()));
  return (
    <div className="space-y-2">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            id={p.id}
            type="button"
            variant="outline"
            role="combobox"
            aria-label={p.id ? undefined : p.placeholder}
            aria-expanded={open}
            aria-invalid={p.invalid || undefined}
            aria-describedby={p.describedBy}
            className={cn("w-full justify-between font-normal", p.invalid && "border-destructive")}
          >
            {p.values.length === 0 ? p.placeholder : p.selectedLabel(p.values.length)}
            <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" aria-hidden="true" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[--radix-popover-trigger-width] p-0" align="start">
          <Command>
            <CommandInput placeholder={p.searchPlaceholder} />
            <CommandList>
              <CommandEmpty>{p.emptyText}</CommandEmpty>
              <CommandGroup>
                {sorted.map((v) => (
                  <CommandItem key={v} value={p.label(v)} onSelect={() => toggle(v)}>
                    <Check
                      className={cn(
                        "mr-2 h-4 w-4",
                        p.values.includes(v) ? "opacity-100" : "opacity-0",
                      )}
                      aria-hidden="true"
                    />
                    {p.label(v)}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {p.values.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {p.values.map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => toggle(v)}
              className={cn(
                badgeVariants({ variant: "outline" }),
                "text-xs gap-1 pr-1.5 ring-offset-background touch:min-h-11 touch:px-3 hover:brightness-95 dark:hover:brightness-125",
                p.color(v),
              )}
              aria-label={t("actions.remove", { name: p.label(v) })}
            >
              {p.label(v)}
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function GenrePicker(props: {
  id?: string;
  values: Genre[];
  onChange: (v: Genre[]) => void;
  invalid?: boolean;
  describedBy?: string;
}) {
  const { t } = useTranslation("songs");
  return (
    <MultiPicker<Genre>
      {...props}
      options={GENRES}
      label={(g) => t(`common:genres.${g}`)}
      color={genreColor}
      placeholder={t("form.selectGenres")}
      selectedLabel={(count) => t("form.genresSelected", { count })}
      searchPlaceholder={t("filters.searchGenres")}
      emptyText={t("filters.noGenres")}
    />
  );
}

export function IssuePicker(props: {
  id?: string;
  values: Issue[];
  onChange: (v: Issue[]) => void;
}) {
  const { t } = useTranslation("reviews");
  return (
    <MultiPicker<Issue>
      {...props}
      options={ISSUES}
      label={(i) => t(`common:issues.${i}`)}
      color={issueColor}
      placeholder={t("fields.noIssues")}
      selectedLabel={(count) => t("fields.issuesSelected", { count })}
      searchPlaceholder={t("fields.searchIssues")}
      emptyText={t("common:empty.noResults")}
    />
  );
}

/** Machine choice as a radio group; wraps on narrow screens. */
export function MachinePicker({
  id,
  value,
  onChange,
  allowNone,
  noneLabel,
  label,
}: {
  id?: string;
  value: MachineType | null;
  onChange: (v: MachineType | null) => void;
  allowNone?: boolean;
  noneLabel?: string;
  label: string;
}) {
  const options: (MachineType | null)[] = [...MACHINE_TYPES, ...(allowNone ? [null] : [])];
  return (
    <div
      id={id}
      role="radiogroup"
      aria-label={label}
      className={cn(
        "grid gap-1.5 rounded-lg border border-border bg-raised p-1",
        allowNone ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3",
      )}
    >
      {options.map((m, idx) => {
        const selected = value === m;
        const focusable = selected || (!options.includes(value) && idx === 0);
        return (
          <Button
            key={m ?? "none"}
            type="button"
            role="radio"
            aria-checked={selected}
            size="sm"
            variant={selected ? "selected" : "ghost"}
            className={cn(
              "min-h-11 px-1.5 text-xs sm:text-sm font-medium",
              !selected && "text-muted-foreground hover:text-foreground hover:bg-control",
              selected && m && MACHINES[m].badge,
            )}
            tabIndex={focusable ? 0 : -1}
            onKeyDown={(e) => {
              if (!["ArrowLeft", "ArrowRight", "ArrowDown", "ArrowUp"].includes(e.key)) return;
              e.preventDefault();
              const delta = ["ArrowRight", "ArrowDown"].includes(e.key) ? 1 : -1;
              const i = (options.indexOf(m) + delta + options.length) % options.length;
              onChange(options[i]!);
              (e.currentTarget.parentElement?.children[i] as HTMLElement)?.focus();
            }}
            onClick={() => onChange(m)}
          >
            {m ? MACHINES[m].label : noneLabel}
          </Button>
        );
      })}
    </div>
  );
}

// --- sections and pagination ----------------------------------------------------------------------

/**
 * Collapsible block per machine. It starts open when it has items and opens
 * by itself when it gets its first item, unless the user collapsed it.
 */
export function MachineSection({
  type,
  count,
  countLabel,
  headingAs: Heading = "h3",
  children,
}: {
  type: MachineType;
  count: number;
  countLabel: string;
  headingAs?: "h2" | "h3";
  children: ReactNode;
}) {
  const [userCollapsed, setUserCollapsed] = useState<boolean | null>(null);
  const collapsed = userCollapsed ?? count === 0;
  const regionId = `machine-section-${type}`;
  return (
    <section
      className={cn(
        "rounded-[10px] border bg-card obsidian-specular overflow-hidden",
        MACHINES[type].border,
      )}
    >
      <Heading>
        <button
          type="button"
          onClick={() => setUserCollapsed(!collapsed)}
          aria-expanded={!collapsed}
          aria-controls={regionId}
          className={cn(
            "w-full flex items-center gap-3 px-4 py-3 hover:bg-raised/80 transition-colors text-left",
            !collapsed && "border-b border-border/80 bg-raised/40",
          )}
        >
          {collapsed ? (
            <ChevronRight className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          ) : (
            <ChevronDown className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
          )}
          <MachineBadge type={type} className="text-xs px-2.5 py-0.5" />
          <span className="font-mono text-xs tabular-nums text-muted-foreground">{countLabel}</span>
        </button>
      </Heading>
      {!collapsed && (
        <div id={regionId} className="p-4">
          {children}
        </div>
      )}
    </section>
  );
}

export function Pagination({
  page,
  pageSize,
  total,
  onPage,
  onPageSize,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (p: number) => void;
  onPageSize?: (s: number) => void;
}) {
  const { t } = useTranslation();
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (total === 0) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  return (
    <nav
      aria-label={t("pagination.page", { page, pages })}
      className="flex flex-wrap items-center justify-between gap-2 pt-2 print:hidden"
    >
      <p className="font-mono text-xs tabular-nums text-muted-foreground whitespace-nowrap">
        {t("pagination.showing", { from, to, total })}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {onPageSize && (
          <label className="flex items-center gap-1.5 text-xs text-muted-foreground whitespace-nowrap shrink-0">
            {t("pagination.perPage")}
            <select
              className="obsidian-select h-8 px-2 font-mono text-xs tabular-nums"
              value={pageSize}
              onChange={(e) => onPageSize(Number(e.target.value))}
            >
              {PAGE_SIZES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            variant="outline"
            size="sm"
            className="h-8 w-8 p-0"
            disabled={page <= 1}
            onClick={() => onPage(page - 1)}
            aria-label={t("pagination.previous")}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </Button>
          <span className="font-mono text-xs tabular-nums text-muted-foreground px-1 whitespace-nowrap">
            {page} / {pages}
          </span>
          <Button
            variant="outline"
            size="sm"
            className="h-8 w-8 p-0"
            disabled={page >= pages}
            onClick={() => onPage(page + 1)}
            aria-label={t("pagination.next")}
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </nav>
  );
}

// --- buttons --------------------------------------------------------------------------------------

export function FavoriteButton({
  active,
  onToggle,
  className,
}: {
  active: boolean;
  onToggle: (next: boolean) => void;
  className?: string;
}) {
  const { t } = useTranslation();
  const label = active ? t("actions.removeFavorite") : t("actions.addFavorite");
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className={cn(
        "h-8 w-8 p-0",
        active &&
          "border-[var(--k-danger-ring)] bg-[var(--k-danger-bg)] text-[var(--k-danger-light)]",
        className,
      )}
      onClick={() => onToggle(!active)}
      aria-pressed={active}
      aria-label={label}
      title={label}
    >
      <Heart className={cn("h-4 w-4", active && "fill-current")} aria-hidden="true" />
    </Button>
  );
}

/** Plays or stops a song in the global player. Hidden for songs without a playable link. */
export function PlayButton({
  track,
  className,
}: {
  track: { url?: string | null; title?: string; artist?: string };
  className?: string;
}) {
  const { t } = useTranslation();
  const player = usePlayer();
  if (!track.url || !videoId(track.url)) return null;
  const playing = player.isPlaying(track.url);
  const label = playing ? t("actions.stop") : t("actions.play");
  return (
    <Button
      type="button"
      variant={playing ? "selected" : "outline"}
      size="sm"
      className={cn("h-8 w-8 p-0", className)}
      aria-pressed={playing}
      aria-label={`${label}: ${track.title ?? ""}`}
      title={label}
      onClick={() =>
        playing
          ? player.stop()
          : player.play({ url: track.url!, title: track.title ?? "", artist: track.artist ?? "" })
      }
    >
      {playing ? (
        <Pause className="h-4 w-4" aria-hidden="true" />
      ) : (
        <Play className="h-4 w-4" aria-hidden="true" />
      )}
    </Button>
  );
}
