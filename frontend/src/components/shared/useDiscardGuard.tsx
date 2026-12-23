import { useState } from "react";
import { useTranslation } from "react-i18next";
import ConfirmDialog from "@/components/shared/ConfirmDialog";

/**
 * For dialogs with a form: closing asks first when something was changed. Render
 * `confirmation` next to the dialog and close through `requestClose`.
 */
export function useDiscardGuard({
  dirty,
  busy,
  onClose,
}: {
  dirty: boolean;
  /** A save is running: closing waits for its result. */
  busy: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [asking, setAsking] = useState(false);
  const requestClose = () => {
    if (busy) return;
    if (dirty) setAsking(true);
    else onClose();
  };
  const confirmation = (
    <ConfirmDialog
      open={asking}
      onOpenChange={setAsking}
      title={t("confirm.discardTitle")}
      description={t("confirm.discardDesc")}
      confirmLabel={t("confirm.discard")}
      cancelLabel={t("confirm.keepEditing")}
      destructive
      onConfirm={() => {
        setAsking(false);
        onClose();
      }}
    />
  );
  return { requestClose, confirmation };
}
