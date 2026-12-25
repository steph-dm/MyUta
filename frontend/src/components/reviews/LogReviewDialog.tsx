import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { useApolloClient, useMutation } from "@apollo/client";
import { useTranslation } from "react-i18next";
import { toast } from "@/lib/toast";
import { Camera, Loader2, Upload } from "lucide-react";
import { EXTRACT_REVIEW, LOG_REVIEW, REVIEW_LISTS } from "@/graphql/reviews";
import { ARTIST_OPTIONS, ARTIST_SONG_OPTIONS } from "@/graphql/library";
import type { MachineType } from "@/gql/graphql";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { FieldError } from "@/components/shared";
import DialogMessage, { type DialogNotice } from "@/components/shared/DialogMessage";
import { useDiscardGuard } from "@/components/shared/useDiscardGuard";
import SongFormFields, { type SongExtras } from "@/components/songs/SongFormFields";
import { useAuth } from "@/contexts/AuthContext";
import { useServerInfo } from "@/hooks/useServerInfo";
import { trackEvent } from "@/lib/analytics";
import { OWN_MESSAGE } from "@/lib/apollo";
import { errorMessage, fieldErrors } from "@/lib/errors";
import { downscaleImage, heicToJpeg, isHeicFile } from "@/lib/heic";
import { MACHINE_TYPES } from "@/lib/machines";
import { normalizeKey } from "@/lib/text";
import { uploadMutation } from "@/lib/upload";
import { isValidYouTubeUrl } from "@/lib/youtube";
import AttachedImage, { type AttachmentStatus } from "./AttachedImage";
import ReviewFields from "./ReviewFields";
import { ArtistCombobox, SongCombobox, type ArtistChoice, type SongChoice } from "./pickers";
import {
  emptyReview,
  toReviewInput,
  validateReview,
  type ReviewErrors,
  type ReviewFormValues,
} from "./form";

interface Attachment {
  file: File;
  status: AttachmentStatus;
  /** Received from the Android Share menu (read only when the user asks). */
  fromShare?: boolean;
  /** A HEIC photo that could not be converted. */
  convertFailed?: boolean;
  /** Why it could not be converted or read; stays until the next try. */
  error?: string;
  /** What to check after it was read. */
  note?: string;
}

/** Converts HEIC/HEIF to JPEG and downscales large raster images; preserves error cause on failure. */
async function prepareImage(file: File): Promise<{ file: File | null; error?: string }> {
  try {
    const converted = (await isHeicFile(file)) ? await heicToJpeg(file) : file;
    const ready = await downscaleImage(converted);
    return { file: ready };
  } catch (err) {
    return {
      file: null,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Pre-selects a song (when opened from a song or artist page). */
  preset?: { artist: ArtistChoice; song?: SongChoice };
  /** Photo to attach when the dialog opens (e.g. received from the Android Share menu). */
  initialImage?: File | null;
}

const emptyExtras: SongExtras = { genres: [], youtubeUrl: "", generatedYoutube: false };

/** Log a take: pick or add artist and song, enter the result; saved in one transaction. */
export default function LogReviewDialog(props: Props) {
  // Each opening starts a fresh form (remount), without resetting state in an effect.
  const [session, setSession] = useState(0);
  const [wasOpen, setWasOpen] = useState(props.open);
  if (props.open !== wasOpen) {
    setWasOpen(props.open);
    if (props.open) setSession((n) => n + 1);
  }
  return <LogReviewForm key={session} {...props} />;
}

function LogReviewForm({ open, onOpenChange, preset, initialImage }: Props) {
  const { t } = useTranslation("reviews");
  const { user } = useAuth();
  const client = useApolloClient();
  const { ocrEnabled, maxUploadBytes } = useServerInfo();
  const id = useId();
  const defaultMachine: MachineType = user?.defaultMachineType ?? MACHINE_TYPES[0]!;

  const [artist, setArtist] = useState<ArtistChoice | null>(preset?.artist ?? null);
  const [song, setSong] = useState<SongChoice | null>(preset?.song ?? null);
  const selectionRef = useRef({ artist, song });
  useEffect(() => {
    selectionRef.current = { artist, song };
  }, [artist, song]);
  const [extras, setExtras] = useState<SongExtras>(emptyExtras);
  const [review, setReview] = useState<ReviewFormValues>(() => emptyReview(defaultMachine));
  const [errors, setErrors] = useState<ReviewErrors>({});
  const [dirty, setDirty] = useState(!!initialImage);
  const [attachment, setAttachment] = useState<Attachment | null>(() =>
    initialImage ? { file: initialImage, status: "converting", fromShare: true } : null,
  );
  const [notice, setNotice] = useState<DialogNotice | null>(null);
  const clearNotice = useCallback(() => setNotice(null), []);
  const reading = attachment?.status === "reading" || attachment?.status === "converting";
  // Generation counter discards stale async HEIC/OCR results if the photo is replaced or removed.
  const photoGen = useRef(0);
  // A shared photo is checked (and converted from HEIC) once when the dialog opens.
  const preparedShare = useRef(false);
  useEffect(() => {
    if (!initialImage || preparedShare.current) return;
    preparedShare.current = true;
    const gen = ++photoGen.current;
    void prepareImage(initialImage).then(({ file, error }) => {
      if (photoGen.current !== gen) return;
      setAttachment(
        file
          ? { file, status: "attached", fromShare: true }
          : {
              file: initialImage,
              status: "failed",
              fromShare: true,
              convertFailed: true,
              error,
            },
      );
    });
  }, [initialImage]);
  const tooLarge = !!attachment && attachment.file.size > maxUploadBytes;
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const [logReview, { loading }] = useMutation(LOG_REVIEW);

  const isNewSong = !!song && !song.id;
  const touch = () => setDirty(true);

  /** Changing the artist (by the user) clears the song; OCR sets both together instead. */
  const chooseArtist = (a: ArtistChoice) => {
    touch();
    setArtist(a);
    if (a.id !== artist?.id || a.name !== artist?.name) setSong(null);
    setErrors((e) => ({ ...e, artist: undefined, song: undefined }));
  };

  /** Keep the converted preview local until the singer explicitly requests extraction. */
  const pickImage = async (e: ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    e.target.value = "";
    if (!picked) return;
    setDirty(true);
    setNotice(null);
    if (!picked.type.startsWith("image/") && !(await isHeicFile(picked))) {
      setNotice({ tone: "error", text: t("photo.notImage") });
      return;
    }
    const gen = ++photoGen.current;
    setAttachment({ file: picked, status: "converting" });
    const { file, error } = await prepareImage(picked);
    if (photoGen.current !== gen) return;
    if (!file) {
      setAttachment({
        file: picked,
        status: "failed",
        convertFailed: true,
        error,
      });
      return;
    }
    setAttachment({ file, status: "attached" });
    // Selecting or sharing a file is only a local preview.
  };

  const retryConvert = async (rawFile: File, fromShare?: boolean) => {
    const gen = ++photoGen.current;
    setAttachment({ file: rawFile, status: "converting", fromShare });
    const { file, error } = await prepareImage(rawFile);
    if (photoGen.current !== gen) return;
    if (!file) {
      setAttachment({
        file: rawFile,
        status: "failed",
        fromShare,
        convertFailed: true,
        error,
      });
      return;
    }
    setAttachment({ file, status: "attached", fromShare });
  };

  const readImage = async (file: File) => {
    const gen = ++photoGen.current;
    setAttachment((a) => ({ ...a, file, status: "reading", error: undefined, note: undefined }));
    let r;
    try {
      const res = await uploadMutation(EXTRACT_REVIEW, {}, "image", file, maxUploadBytes);
      r = res.extractReviewFromImage;
    } catch (err) {
      if (photoGen.current !== gen) return;
      setAttachment((a) => ({ ...a, file, status: "failed", error: errorMessage(err, t) }));
      return;
    }
    if (photoGen.current !== gen) return;
    trackEvent({ name: "extract_review_from_image" });

    // Match artist and song against the library separately so lookup failures never discard OCR results.
    let matchedArtist: ArtistChoice | null = null;
    let matchedSong: SongChoice | null = null;
    let lookupFailed = false;
    try {
      const names = [r.artistName, r.artistNameAlt].filter(Boolean) as string[];
      for (const name of names) {
        const { data } = await client.query({
          query: ARTIST_OPTIONS,
          variables: { search: name },
          context: OWN_MESSAGE,
        });
        if (photoGen.current !== gen) return;
        const hit = data.artists.items.find((a) => normalizeKey(a.name) === normalizeKey(name));
        if (hit) {
          matchedArtist = { id: hit.id, name: hit.name };
          break;
        }
      }
      if (matchedArtist?.id) {
        const { data } = await client.query({
          query: ARTIST_SONG_OPTIONS,
          variables: { id: matchedArtist.id },
          context: OWN_MESSAGE,
        });
        if (photoGen.current !== gen) return;
        const titles = [r.songTitle, r.songTitleAlt]
          .filter(Boolean)
          .map((s) => normalizeKey(s as string));
        const hit = data.artist?.songs.find((s) => titles.includes(normalizeKey(s.title)));
        if (hit)
          matchedSong = {
            id: hit.id,
            title: hit.title,
            genres: hit.genres,
            youtubeUrl: hit.youtubeUrl,
          };
      }
    } catch (lookupErr) {
      if (photoGen.current !== gen) return;
      console.warn("ocr_library_match_failed", { error: String(lookupErr) });
      lookupFailed = true;
    }

    if (!selectionRef.current.artist && !selectionRef.current.song) {
      setArtist(matchedArtist ?? { name: r.artistName });
      setSong(matchedSong ?? { title: r.songTitle });
      setExtras((x) => ({ ...x, genres: r.genres.length ? r.genres : x.genres }));
    }
    setReview((v) => ({
      ...v,
      score: r.score != null ? r.score.toFixed(3) : v.score,
      date: r.date ?? v.date,
      machineType: r.machineType ?? v.machineType,
      issues: r.issues.length ? r.issues : v.issues,
      notes: v.notes || r.notes || "",
      details: r.details
        ? Object.fromEntries(
            Object.entries(r.details)
              .filter(([k, val]) => k !== "__typename" && val != null)
              .map(([k, val]) => [k, String(val)]),
          )
        : v.details,
    }));
    setDirty(true);
    setAttachment((a) => ({
      ...a,
      file,
      status: "read",
      note: lookupFailed
        ? t("log.ocrNotMatched")
        : r.machineType
          ? t("log.ocrDone")
          : t("log.ocrMachineUnknown"),
    }));
  };

  const saving = useRef(false);
  const attempt = useRef<{ payload: string; id: string } | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving.current || reading) return;
    const next: ReviewErrors = validateReview(review, t);
    if (!artist) next.artist = t("validation.artist");
    if (!song) next.song = t("validation.song");
    if (isNewSong && extras.genres.length === 0) next.genres = t("validation.genre");
    if (isNewSong && extras.youtubeUrl.trim() && !isValidYouTubeUrl(extras.youtubeUrl))
      next.youtubeUrl = t("common:errors.reasons.INVALID_YOUTUBE_URL");
    setErrors(next);
    setNotice(null);
    if (Object.keys(next).length) return;
    try {
      saving.current = true;
      const repeat = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "repeat";
      const variables = {
        song: song!.id
          ? { songId: song!.id }
          : {
              song: {
                title: song!.title,
                artistName: artist!.name,
                genres: extras.genres,
                youtubeUrl: extras.youtubeUrl.trim() || null,
                generatedYoutube: extras.generatedYoutube,
              },
            },
        review: toReviewInput(review),
      };
      const payload = JSON.stringify(variables);
      if (
        attempt.current?.payload !== payload &&
        typeof globalThis.crypto?.randomUUID === "function"
      ) {
        attempt.current = { payload, id: crypto.randomUUID() };
      }
      const { data } = await logReview({
        variables: { ...variables, song: { ...variables.song, requestId: attempt.current?.id } },
        // "Save & sing again" keeps the song list open; it has to learn about a new song
        refetchQueries:
          repeat && isNewSong && artist!.id ? [...REVIEW_LISTS, "ArtistSongOptions"] : REVIEW_LISTS,
      });
      attempt.current = null;
      trackEvent({
        name: "add_review",
        data: { machineType: review.machineType, fromScreenshot: attachment?.status === "read" },
      });
      setDirty(false);
      if (repeat && data) {
        setNotice({ tone: "done", text: t("toast.added") });
        const saved = data.logReview.song;
        setArtist(saved.artist);
        setSong(saved);
        setAttachment(null);
        setExtras(emptyExtras); // they belong to the song just saved, not to the next new one
        setReview({
          ...emptyReview(review.machineType),
          date: review.date,
          keyChange: review.keyChange,
          variant: review.variant,
        });
        const form = e.target as HTMLFormElement;
        requestAnimationFrame(() => {
          const score = form.querySelector<HTMLInputElement>('input[id$="-score"]');
          score?.focus({ preventScroll: true });
          score?.scrollIntoView({ block: "center" }); // the message line made the form shorter
        });
      } else {
        toast.success(t("toast.added"));
        onOpenChange(false);
      }
    } catch (err) {
      setErrors(fieldErrors(err, t));
      setNotice({ tone: "error", text: errorMessage(err, t) });
    } finally {
      saving.current = false;
    }
  };

  const { requestClose, confirmation } = useDiscardGuard({
    dirty,
    busy: loading,
    onClose: () => {
      setDirty(false);
      onOpenChange(false);
    },
  });

  return (
    <>
      <Dialog open={open} onOpenChange={(o) => !o && requestClose()}>
        <DialogContent className="sm:max-w-[640px] max-h-[90dvh] p-0 gap-0 flex flex-col overflow-hidden">
          <DialogHeader className="shrink-0 px-5 pt-5 pb-3.5 border-b border-border text-left">
            <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2.5 pr-7">
              <div>
                <DialogTitle>{t("log.title")}</DialogTitle>
                <DialogDescription>{t("log.description")}</DialogDescription>
              </div>
              {ocrEnabled && (
                <div className="flex flex-wrap gap-2">
                  <input
                    ref={fileInput}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => void pickImage(e)}
                  />
                  <input
                    ref={cameraInput}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => void pickImage(e)}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={reading}
                    onClick={() => fileInput.current?.click()}
                    className="gap-2"
                  >
                    {reading ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Upload className="h-4 w-4" aria-hidden="true" />
                    )}
                    {reading ? t("log.reading") : t("log.importShot")}
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={reading}
                    onClick={() => cameraInput.current?.click()}
                    className="gap-2 sm:hidden"
                  >
                    <Camera className="h-4 w-4" aria-hidden="true" />
                    {t("log.takePhoto")}
                  </Button>
                </div>
              )}
            </div>
          </DialogHeader>

          <form
            onSubmit={submit}
            onChange={touch}
            className="flex flex-col flex-1 min-h-0"
            noValidate
          >
            {/* its own background lets the browser scroll it as one layer, without redrawing */}
            <div className="flex-1 overflow-y-auto bg-card px-5 py-4 space-y-4">
              {attachment && (
                <AttachedImage
                  file={attachment.file}
                  status={attachment.status}
                  canRead={ocrEnabled && !tooLarge && !attachment.convertFailed}
                  error={attachment.error}
                  message={
                    attachment.convertFailed
                      ? t("photo.convertFailed")
                      : tooLarge
                        ? t("photo.tooLarge", { maxMb: Math.round(maxUploadBytes / 1048576) })
                        : !ocrEnabled
                          ? t("photo.ocrDisabled")
                          : attachment.status === "attached" && attachment.fromShare
                            ? t("photo.shared")
                            : attachment.note
                  }
                  onRead={() => void readImage(attachment.file)}
                  onRetryConvert={
                    attachment.convertFailed
                      ? () => void retryConvert(attachment.file, attachment.fromShare)
                      : undefined
                  }
                  onRemove={() => {
                    photoGen.current++;
                    setAttachment(null);
                  }}
                />
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label htmlFor={`${id}-artist`}>{t("log.artist")}</Label>
                  <ArtistCombobox
                    id={`${id}-artist`}
                    value={artist}
                    onSelect={chooseArtist}
                    invalid={!!errors.artist}
                    describedBy={errors.artist ? `${id}-artist-error` : undefined}
                  />
                  <FieldError id={`${id}-artist-error`} message={errors.artist} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor={`${id}-song`}>{t("log.song")}</Label>
                  <SongCombobox
                    id={`${id}-song`}
                    artistId={artist?.id}
                    value={song}
                    disabled={!artist}
                    onSelect={(s) => {
                      touch();
                      setSong(s);
                      setErrors((e) => ({ ...e, song: undefined }));
                    }}
                    invalid={!!errors.song}
                    describedBy={errors.song ? `${id}-song-error` : undefined}
                  />
                  <FieldError id={`${id}-song-error`} message={errors.song} />
                </div>
              </div>
              {isNewSong && (
                <SongFormFields
                  value={extras}
                  onChange={(v) => {
                    touch();
                    setExtras(v);
                  }}
                  artistName={artist?.name ?? ""}
                  title={song?.title ?? ""}
                  errors={{ genres: errors.genres, youtubeUrl: errors.youtubeUrl }}
                />
              )}
              <ReviewFields
                value={review}
                onChange={(v) => {
                  touch();
                  setReview(v);
                }}
                errors={errors}
              />
            </div>
            <div className="shrink-0 space-y-2.5 border-t border-border bg-rail/85 px-5 py-3">
              <DialogMessage notice={notice} onDone={clearNotice} />
              <div className="flex flex-wrap justify-end gap-2">
                <Button type="button" variant="outline" disabled={loading} onClick={requestClose}>
                  {t("common:actions.cancel")}
                </Button>
                <Button type="submit" disabled={loading || reading}>
                  {loading ? t("log.submitting") : t("log.submit")}
                </Button>
                <Button
                  type="submit"
                  value="repeat"
                  variant="outline"
                  disabled={loading || reading}
                >
                  {t("log.repeat")}
                </Button>
              </div>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      {confirmation}
    </>
  );
}
