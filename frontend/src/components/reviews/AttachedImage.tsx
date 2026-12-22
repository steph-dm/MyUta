import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Loader2, ScanText, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { intlLocale } from "@/i18n";

export type AttachmentStatus = "converting" | "attached" | "reading" | "read" | "failed";

function formatSize(bytes: number, locale: string): string {
  const mb = bytes / (1024 * 1024);
  const fmt = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  return mb >= 1
    ? `${fmt.format(mb)} MB`
    : `${fmt.format(Math.max(1, Math.round(bytes / 1024)))} KB`;
}

interface Props {
  file: File;
  status: AttachmentStatus;
  /** Shown when the photo cannot be used (too large, reading disabled…). */
  message?: string;
  /** Error cause message shown in role="alert" when conversion or reading fails. */
  error?: string;
  canRead: boolean;
  onRead: () => void;
  onRetryConvert?: () => void;
  onRemove: () => void;
}

/** The attached result photo: preview, name and size, with "Read result" and "Remove". */
export default function AttachedImage({
  file,
  status,
  message,
  error,
  canRead,
  onRead,
  onRetryConvert,
  onRemove,
}: Props) {
  const { t } = useTranslation("reviews");
  const imgRef = useRef<HTMLImageElement>(null);
  const converting = status === "converting";
  useEffect(() => {
    const img = imgRef.current;
    if (converting || !img) return;
    const objectUrl = URL.createObjectURL(file);
    img.src = objectUrl;
    return () => {
      img.removeAttribute("src");
      URL.revokeObjectURL(objectUrl);
    };
  }, [file, converting]);
  const reading = status === "reading" || converting;

  return (
    <div
      role="group"
      aria-label={t("photo.label")}
      className="flex items-start gap-3 rounded-lg border border-border bg-raised/70 p-3"
    >
      {converting ? (
        <div
          className="flex h-20 w-20 shrink-0 items-center justify-center rounded-md border border-border bg-control"
          aria-hidden="true"
        >
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <img
          ref={imgRef}
          alt={t("photo.preview", { name: file.name })}
          className="h-20 w-20 shrink-0 rounded-md object-cover border border-[var(--k-border-strong)]"
        />
      )}
      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
          {t("photo.label")}
        </p>
        <p className="text-sm font-medium truncate" title={file.name}>
          {file.name}
        </p>
        <p className="font-mono text-xs text-muted-foreground tabular-nums">
          {formatSize(file.size, intlLocale())}
        </p>
        {status === "converting" && (
          <p role="status" className="text-xs text-muted-foreground">
            {t("photo.converting")}
          </p>
        )}
        {(error || status === "failed") && (message || error) ? (
          <p role="alert" className="text-xs font-medium text-[var(--k-danger-light)] break-words">
            {[message, error].filter(Boolean).join(" — ")}
          </p>
        ) : (
          message && (
            <p role="status" className="text-xs text-muted-foreground">
              {message}
            </p>
          )
        )}
        <div className="flex flex-wrap gap-2 pt-1">
          {onRetryConvert && status === "failed" && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onRetryConvert}
              className="gap-1 whitespace-normal h-auto min-h-11 max-w-full"
            >
              {t("common:actions.retry")}
            </Button>
          )}
          {canRead && status !== "converting" && (
            <Button
              type="button"
              size="sm"
              variant={status === "read" ? "outline" : "default"}
              disabled={reading}
              onClick={onRead}
              className="gap-1 whitespace-normal h-auto min-h-10 max-w-full"
            >
              {reading ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <ScanText className="h-4 w-4" aria-hidden="true" />
              )}
              {reading
                ? t("log.reading")
                : status === "read" || status === "failed"
                  ? t("photo.reread")
                  : t("photo.read")}
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={reading}
            onClick={onRemove}
            className="gap-1 whitespace-normal h-auto min-h-10 max-w-full"
          >
            <X className="h-4 w-4" aria-hidden="true" />
            {t("photo.remove")}
          </Button>
        </div>
      </div>
    </div>
  );
}
