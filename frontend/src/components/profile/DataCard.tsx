import { useRef, useState, type ChangeEvent } from "react";
import { useApolloClient } from "@apollo/client";
import { useTranslation } from "react-i18next";
import { toast } from "@/lib/toast";
import { Database, Download, Upload } from "lucide-react";
import { IMPORT_DATA } from "@/graphql/account";
import { REVIEW_LISTS } from "@/graphql/reviews";
import type { ImportDataMutation } from "@/gql/graphql";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { pageLeft } from "@/lib/accountPage";
import { isAccountChanged, noteChange, requestHeaders, sessionEvents } from "@/lib/apollo";
import { trackEvent } from "@/lib/analytics";
import { downloadBlob, filenameFromDisposition } from "@/lib/download";
import { failedMessage, UploadError } from "@/lib/errors";
import { useServerInfo } from "@/hooks/useServerInfo";
import { uploadMutation } from "@/lib/upload";

type Result = ImportDataMutation["importData"];

/** Export (file download from /export) and import (multipart upload) with a detailed result. */
export default function DataCard() {
  const { t } = useTranslation("profile");
  const client = useApolloClient();
  const { maxUploadBytes } = useServerInfo();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<"json" | "csv" | "bridge" | "import" | null>(null);
  const [result, setResult] = useState<Result | null>(null);

  const exportAs = async (format: "json" | "csv" | "bridge") => {
    setBusy(format);
    try {
      let res: Response;
      try {
        res = await fetch(`/export?format=${format}`, {
          credentials: "include",
          headers: requestHeaders(),
        });
      } catch {
        throw new UploadError([
          { message: "Network error", extensions: { code: "NETWORK_ERROR" } },
        ]);
      }
      if (!res.ok) {
        const body = (await res.json().catch(() => ({ errors: [] }))) as {
          errors?: { message: string; extensions?: Record<string, unknown> }[];
        };
        const errors = body.errors ?? [];
        if (isAccountChanged(errors)) sessionEvents.emit("switched");
        if (res.status === 401 || errors.some((e) => e.extensions?.code === "UNAUTHENTICATED")) {
          sessionEvents.emit("expired");
        }
        throw new UploadError(
          errors.length || res.status < 500
            ? errors
            : [{ message: "Service unavailable", extensions: { code: "SERVICE_UNAVAILABLE" } }],
        );
      }
      const body = await res.blob();
      if (pageLeft()) return; // this account has just been signed out
      downloadBlob(
        body,
        filenameFromDisposition(
          res.headers.get("Content-Disposition"),
          format === "bridge" ? "myuta-export.bridge.json" : `myuta-export.${format}`,
        ),
      );
      trackEvent({ name: "export_data" });
    } catch (e) {
      toast.error(failedMessage("export", e, t));
    } finally {
      setBusy(null);
    }
  };

  const importFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setBusy("import");
    try {
      const data = await uploadMutation(IMPORT_DATA, {}, "file", file, maxUploadBytes);
      setResult(data.importData);
      trackEvent({
        name: "import_data",
        data: { reviewsImported: data.importData.reviewsImported },
      });
      // the import itself worked; a refresh that fails is reported on its own
      noteChange();
      await Promise.resolve(client.refetchQueries({ include: REVIEW_LISTS })).catch(
        (err: unknown) => console.warn("refresh_after_import_failed", { error: String(err) }),
      );
    } catch (err) {
      toast.error(failedMessage("import", err, t));
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base flex items-center gap-2">
          <Database className="h-4 w-4 text-[var(--k-primary-light)]" aria-hidden="true" />{" "}
          {t("data.title")}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-border bg-raised/60 p-3.5">
          <div>
            <p className="font-medium text-sm">{t("data.export")}</p>
            <p className="text-xs text-muted-foreground">{t("data.exportDesc")}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {(["json", "csv", "bridge"] as const).map((f) => (
              <Button
                key={f}
                variant="outline"
                size="sm"
                className="gap-1.5 font-mono text-xs min-h-11"
                disabled={busy !== null}
                onClick={() => void exportAs(f)}
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                {f === "bridge" ? t("data.bridge") : f.toUpperCase()}
              </Button>
            ))}
          </div>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-border bg-raised/60 p-3.5">
          <div>
            <p className="font-medium text-sm">{t("data.import")}</p>
            <p className="text-xs text-muted-foreground">{t("data.importDesc")}</p>
          </div>
          <input
            ref={input}
            type="file"
            accept=".json,.csv,application/json,text/csv"
            className="hidden"
            onChange={importFile}
          />
          <Button
            variant="outline"
            size="sm"
            className="gap-2"
            disabled={busy !== null}
            onClick={() => input.current?.click()}
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            {busy === "import" ? t("data.importing") : t("data.import")}
          </Button>
        </div>
      </CardContent>
      <Dialog open={!!result} onOpenChange={(o) => !o && setResult(null)}>
        <DialogContent className="max-h-[80vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("data.resultTitle")}</DialogTitle>
            <DialogDescription className="sr-only">{t("data.resultDesc")}</DialogDescription>
          </DialogHeader>
          {result && (
            <div className="space-y-3 text-sm">
              <ul className="space-y-1">
                <li>{t("data.resultImported", { count: result.reviewsImported })}</li>
                <li>{t("data.resultDuplicate", { count: result.reviewsDuplicate })}</li>
                <li>{t("data.resultSkipped", { count: result.reviewsSkipped })}</li>
                <li>
                  {t("data.resultFavorites", {
                    favorites: result.favoritesImported,
                    goals: result.goalsImported,
                  })}
                </li>
              </ul>
              {result.errors.length > 0 && (
                <ul className="divide-y rounded-md border">
                  {result.errors.map((e, i) => (
                    <li key={i} className="p-2">
                      <span className="font-medium">
                        {t("data.errorRow", { section: e.section, row: e.row })}
                      </span>
                      {e.field ? ` (${e.field})` : ""}:{" "}
                      {t(`common:errors.reasons.${e.code}`, { defaultValue: e.message })}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </Card>
  );
}
