import type { Asset, MadeIt } from "@recipeflare/schema";
import { Camera, CloudOff, Trash2, X } from "lucide-react";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Button, SMALL_BUTTON_CLASS } from "../../ui/Button";
import { FieldProblem, TextArea } from "../../ui/Field";
import { FIELD } from "../../ui/field";
import { Notice } from "../../ui/Notice";
import { Sheet } from "../../ui/Sheet";
import type { DraftPhoto, MadeItDraft, Outcome } from "./household";

type MadeItSheetProps = {
  open: boolean;
  onClose: () => void;
  /** The entry being changed; left out, the sheet adds one. */
  entry?: MadeIt;
  /** The cook's own day: a new entry's day, and the latest a day may be. */
  today: string;
  onSave: (draft: MadeItDraft) => Promise<Outcome>;
  /** Offered only on an entry being changed, and only with a handler. */
  onDelete?: (entry: MadeIt) => Promise<Outcome>;
  photoUrl: (asset: Asset, size: "thumb" | "full") => string | undefined;
  /**
   * From cook mode's Done: "Just close" and a save leave cook mode through it,
   * and the quiet button says "Just close". The sheet's own Close, Escape and
   * a tap outside only close the sheet, so the cook's place is never lost by
   * accident. Without it, the quiet button is Cancel.
   */
  onLeave?: () => void;
  /** The words above the boxes, from cook mode. */
  lead?: ReactNode;
  /** No connection: an entry is kept on the server, so it cannot be saved now. */
  offline?: boolean;
};

const emptyDraft = (today: string): MadeItDraft => ({ madeOn: today, note: "", photo: null });

const draftOf = (entry: MadeIt): MadeItDraft => ({
  madeOn: entry.madeOn,
  note: entry.note,
  photo: entry.photo ? { kind: "kept", asset: entry.photo } : null,
});

/**
 * One time a recipe was made: the day, a note and a photo of the dish, all
 * but the day optional. It adds an entry, from the recipe or from cook mode's
 * Done, or changes one. Nothing is added unless Save is pressed.
 */
export function MadeItSheet({
  open,
  onClose,
  entry,
  today,
  onSave,
  onDelete,
  photoUrl,
  onLeave,
  lead,
  offline = false,
}: MadeItSheetProps) {
  const fromCooking = onLeave !== undefined;
  const [draft, setDraft] = useState<MadeItDraft>(() =>
    entry ? draftOf(entry) : emptyDraft(today),
  );
  const [busy, setBusy] = useState<"save" | "delete" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const dayId = useId();
  const photoInput = useRef<HTMLInputElement>(null);

  // Each time it opens, it starts from the entry as it is, or from today.
  useEffect(() => {
    if (open) {
      setDraft(entry ? draftOf(entry) : emptyDraft(today));
      setProblem(null);
      setConfirming(false);
    }
  }, [open, entry, today]);

  // A photo chosen on the device is shown from it until the sheet lets it go.
  const chosen = draft.photo?.kind === "new" ? draft.photo.url : null;
  useEffect(
    () => () => {
      if (chosen) {
        URL.revokeObjectURL(chosen);
      }
    },
    [chosen],
  );

  const setPhoto = (photo: DraftPhoto | null) => setDraft((now) => ({ ...now, photo }));
  const dayProblem =
    draft.madeOn === ""
      ? "Choose the day."
      : draft.madeOn > today
        ? "That day has not come yet."
        : null;

  const save = async () => {
    if (dayProblem) {
      return;
    }
    setBusy("save");
    setProblem(null);
    const outcome = await onSave({ ...draft, note: draft.note.trim() });
    setBusy(null);
    if (outcome.ok) {
      (onLeave ?? onClose)();
    } else {
      setProblem(outcome.message);
    }
  };

  const remove = async () => {
    if (!entry || !onDelete) {
      return;
    }
    setBusy("delete");
    setProblem(null);
    const outcome = await onDelete(entry);
    setBusy(null);
    if (outcome.ok) {
      onClose();
    } else {
      setProblem(outcome.message);
      setConfirming(false);
    }
  };

  const preview =
    draft.photo?.kind === "new"
      ? draft.photo.url
      : draft.photo?.kind === "kept"
        ? photoUrl(draft.photo.asset, "thumb")
        : undefined;

  const footer = confirming ? (
    <>
      <Button variant="quiet" onClick={() => setConfirming(false)}>
        Keep it
      </Button>
      <Button
        icon={<Trash2 aria-hidden="true" size="1.25rem" />}
        busy={busy === "delete"}
        onClick={() => void remove()}
      >
        Delete entry
      </Button>
    </>
  ) : (
    <>
      {entry && onDelete ? (
        <Button
          variant="quiet"
          className="mr-auto"
          icon={<Trash2 aria-hidden="true" size="1.25rem" />}
          disabled={offline || busy !== null}
          onClick={() => setConfirming(true)}
        >
          Delete
        </Button>
      ) : (
        <Button variant="quiet" onClick={onLeave ?? onClose}>
          {fromCooking ? "Just close" : "Cancel"}
        </Button>
      )}
      <Button
        busy={busy === "save"}
        disabled={offline || dayProblem !== null || busy === "delete"}
        onClick={() => void save()}
      >
        {fromCooking ? "Save and close" : "Save"}
      </Button>
    </>
  );

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={entry ? "Change this entry" : "I made this"}
      footer={footer}
    >
      {offline ? (
        <Notice icon={<CloudOff aria-hidden="true" size="1.125rem" className="flex-none" />}>
          You are offline. The timeline is kept on the server, so this cannot be saved until there
          is a connection.
        </Notice>
      ) : null}
      {problem ? <Notice problem>{problem}</Notice> : null}
      {confirming ? (
        <p className="px-4 py-4">
          This entry{entry?.photo ? " and its photo" : ""} will be deleted for everyone in the
          household. This cannot be undone.
        </p>
      ) : (
        <div className="grid gap-4 px-4 py-4">
          {lead}
          <div>
            <label htmlFor={dayId} className="mb-1 block text-sm font-semibold">
              Day
            </label>
            <input
              id={dayId}
              type="date"
              value={draft.madeOn}
              max={today}
              aria-invalid={dayProblem ? true : undefined}
              aria-describedby={dayProblem ? `${dayId}-problem` : undefined}
              onChange={(event) => setDraft((now) => ({ ...now, madeOn: event.target.value }))}
              className={`${FIELD} max-w-[14rem]`}
            />
            {dayProblem ? <FieldProblem id={`${dayId}-problem`}>{dayProblem}</FieldProblem> : null}
          </div>
          <TextArea
            label="Note"
            hint="Optional. What you changed, and how it went."
            value={draft.note}
            onChange={(note) => setDraft((now) => ({ ...now, note }))}
          />
          <div>
            <p className="mb-1 text-sm font-semibold">Photo of the dish</p>
            {preview ? (
              <div className="flex flex-wrap items-center gap-3">
                <img
                  src={preview}
                  alt="The dish, for this entry"
                  width={96}
                  height={96}
                  className="size-24 rounded-sm border border-rule bg-skeleton object-cover"
                />
                <button type="button" className={SMALL_BUTTON_CLASS} onClick={() => setPhoto(null)}>
                  <X aria-hidden="true" size="1.125rem" />
                  Remove photo
                </button>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  className={SMALL_BUTTON_CLASS}
                  onClick={() => photoInput.current?.click()}
                >
                  <Camera aria-hidden="true" size="1.125rem" />
                  Add a photo
                </button>
                <p className="mt-1 text-sm">
                  Optional. It shows on the timeline, not with the recipe's own photos.
                </p>
              </>
            )}
            <input
              ref={photoInput}
              type="file"
              accept="image/*"
              tabIndex={-1}
              aria-hidden="true"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) {
                  setPhoto({ kind: "new", file, url: URL.createObjectURL(file) });
                }
              }}
            />
          </div>
        </div>
      )}
    </Sheet>
  );
}
