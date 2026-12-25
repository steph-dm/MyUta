import { useState, type FormEvent } from "react";
import { useMutation } from "@apollo/client";
import { useTranslation } from "react-i18next";
import { toast } from "@/lib/toast";
import { REVIEW_LISTS, UPDATE_REVIEW } from "@/graphql/reviews";
import type { ReviewCoreFragment } from "@/gql/graphql";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import DialogMessage from "@/components/shared/DialogMessage";
import { useDiscardGuard } from "@/components/shared/useDiscardGuard";
import { trackEvent } from "@/lib/analytics";
import { errorMessage, fieldErrors } from "@/lib/errors";
import ReviewFields from "./ReviewFields";
import {
  fromReview,
  toReviewInput,
  validateReview,
  type ReviewErrors,
  type ReviewFormValues,
} from "./form";

interface Props {
  review: ReviewCoreFragment | null;
  song: { title: string; artistName: string } | null;
  onClose: () => void;
}

/** What would be saved, for comparing: spaces, emptied fields and the order of issues do not count. */
const savedForm = (v: ReviewFormValues) =>
  JSON.stringify(toReviewInput({ ...v, issues: [...v.issues].sort() }));

/** Remounted per review, so the form always starts from that review. */
export default function EditReviewDialog(props: Props) {
  return props.review ? (
    <EditReviewForm key={props.review.id} {...props} review={props.review} />
  ) : null;
}

function EditReviewForm({ review, song, onClose }: Props & { review: ReviewCoreFragment }) {
  const { t } = useTranslation("reviews");
  const [initial] = useState<ReviewFormValues>(() => fromReview(review));
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<ReviewErrors>({});
  const [update, { loading }] = useMutation(UPDATE_REVIEW, { refetchQueries: REVIEW_LISTS });

  const { requestClose, confirmation } = useDiscardGuard({
    dirty: savedForm(values) !== savedForm(initial),
    busy: loading,
    onClose,
  });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const next = validateReview(values, t);
    setErrors(next);
    if (Object.keys(next).length) return;
    try {
      await update({ variables: { id: review.id, input: toReviewInput(values) } });
      trackEvent({ name: "edit_review" });
      toast.success(t("toast.updated"));
      onClose();
    } catch (err) {
      setErrors({ ...fieldErrors(err, t), form: errorMessage(err, t) });
    }
  };

  return (
    <>
      <Dialog open onOpenChange={(o) => !o && requestClose()}>
        <DialogContent className="sm:max-w-[560px] max-h-[90vh] p-0 gap-0 flex flex-col overflow-hidden">
          <DialogHeader className="shrink-0 px-5 pt-5 pb-3.5 border-b border-border text-left pr-10">
            <DialogTitle>{t("edit.title")}</DialogTitle>
            {song && (
              <DialogDescription>
                {t("edit.description", { song: song.title, artist: song.artistName })}
              </DialogDescription>
            )}
          </DialogHeader>
          <form onSubmit={submit} className="flex flex-col flex-1 min-h-0" noValidate>
            {/* its own background lets the browser scroll it as one layer, without redrawing */}
            <div className="flex-1 overflow-y-auto bg-card px-5 py-4 space-y-4">
              <ReviewFields value={values} onChange={setValues} errors={errors} />
            </div>
            <div className="shrink-0 space-y-2.5 border-t border-border bg-rail/85 px-5 py-3">
              {errors.form && <DialogMessage notice={{ tone: "error", text: errors.form }} />}
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" disabled={loading} onClick={requestClose}>
                  {t("common:actions.cancel")}
                </Button>
                <Button type="submit" disabled={loading}>
                  {loading ? t("common:actions.saving") : t("edit.submit")}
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
