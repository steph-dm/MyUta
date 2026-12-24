import { useState } from "react";
import { useMutation } from "@apollo/client";
import { useTranslation } from "react-i18next";
import { toast } from "@/lib/toast";
import { DELETE_SONG } from "@/graphql/library";
import { REVIEW_LISTS } from "@/graphql/reviews";
import ConfirmDialog from "@/components/shared/ConfirmDialog";
import { trackEvent } from "@/lib/analytics";
import { errorMessage } from "@/lib/errors";

export default function DeleteSongDialog({
  song,
  onClose,
  onDeleted,
}: {
  song: { id: string; title: string; reviewCount: number } | null;
  onClose: () => void;
  onDeleted?: () => void;
}) {
  const { t } = useTranslation("songs");
  const [remove, { loading }] = useMutation(DELETE_SONG, { refetchQueries: REVIEW_LISTS });
  const [error, setError] = useState<string>();
  const close = () => {
    setError(undefined);
    onClose();
  };
  return (
    <ConfirmDialog
      open={!!song}
      onOpenChange={(o) => !o && close()}
      title={t("delete.title", { title: song?.title })}
      description={t("delete.description", { count: song?.reviewCount ?? 0 })}
      confirmLabel={loading ? t("common:actions.deleting") : t("common:actions.delete")}
      destructive
      busy={loading}
      error={error}
      onConfirm={async () => {
        if (!song) return;
        setError(undefined);
        try {
          await remove({ variables: { id: song.id } });
          trackEvent({ name: "delete_song" });
          toast.success(t("delete.done"));
          close();
          onDeleted?.();
        } catch (err) {
          setError(errorMessage(err, t));
        }
      }}
    />
  );
}
