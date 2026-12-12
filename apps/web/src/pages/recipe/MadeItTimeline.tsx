import type { Asset, MadeIt } from "@recipeflare/schema";
import { CalendarCheck, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button, SMALL_BUTTON_CLASS } from "../../ui/Button";
import { Notice } from "../../ui/Notice";
import { SectionHead } from "../../ui/SectionHead";
import { Sheet } from "../../ui/Sheet";
import { formatDay, type MadeItDraft, type Outcome } from "./household";
import { MadeItSheet } from "./MadeItSheet";

/** How many entries show before the rest are asked for. */
const SHOWN = 3;

type Editing = { kind: "add" } | { kind: "change"; entry: MadeIt } | null;

/**
 * The made-it timeline: each time the recipe was made, newest first, with
 * who made it, a note and a photo of the dish. "I made this" adds today's.
 * Only the one who made an entry changes it; the owner may also delete it.
 */
export function MadeItTimeline({
  entries,
  me,
  today,
  photoUrl,
  onViewPhoto,
  onAdd,
  onChange,
  onDelete,
  offline = false,
}: {
  /** Newest first. Null while they load. */
  entries: MadeIt[] | null;
  me: { id: string; owner: boolean };
  today: string;
  photoUrl: (asset: Asset, size: "thumb" | "full") => string | undefined;
  /** Opens an entry's photo full size. */
  onViewPhoto: (entry: MadeIt) => void;
  onAdd?: (draft: MadeItDraft) => Promise<Outcome>;
  onChange?: (entry: MadeIt, draft: MadeItDraft) => Promise<Outcome>;
  onDelete?: (entry: MadeIt) => Promise<Outcome>;
  offline?: boolean;
}) {
  const [all, setAll] = useState(false);
  const [editing, setEditing] = useState<Editing>(null);
  const [deleting, setDeleting] = useState<MadeIt | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const shown = entries && !all ? entries.slice(0, SHOWN) : entries;
  const hidden = entries ? entries.length - (shown?.length ?? 0) : 0;

  const removeOther = async () => {
    if (!deleting || !onDelete) {
      return;
    }
    setBusy(true);
    setProblem(null);
    const outcome = await onDelete(deleting);
    setBusy(false);
    setDeleting(null);
    if (!outcome.ok) {
      setProblem(outcome.message);
    }
  };

  return (
    <section aria-labelledby="made-it-heading">
      <SectionHead id="made-it-heading" title="Made it">
        {onAdd ? (
          <button
            type="button"
            className={SMALL_BUTTON_CLASS}
            disabled={offline}
            aria-haspopup="dialog"
            onClick={() => setEditing({ kind: "add" })}
          >
            <CalendarCheck aria-hidden="true" size="1.125rem" />I made this
          </button>
        ) : null}
      </SectionHead>
      {problem ? <Notice problem>{problem}</Notice> : null}
      {shown === null ? (
        <ul aria-hidden="true" data-testid="timeline-skeleton">
          {["a", "b"].map((row) => (
            <li key={row} className="grid gap-2 border-t border-rule px-4 py-3">
              <span className="skeleton h-4 w-2/5" />
              <span className="skeleton h-3 w-3/5" />
            </li>
          ))}
        </ul>
      ) : shown.length === 0 ? (
        <p className="border-t border-rule px-4 py-3">
          Nobody has marked it as made yet.
          {onAdd ? " “I made this” adds today, with a note or a photo if you like." : ""}
        </p>
      ) : (
        <ol aria-label="Times it was made">
          {shown.map((entry) => {
            const mine = entry.member.id === me.id;
            const thumb = entry.photo ? photoUrl(entry.photo, "thumb") : undefined;
            return (
              <li key={entry.id} className="flex items-start gap-3 border-t border-rule px-4 py-3">
                {thumb ? (
                  <button
                    type="button"
                    onClick={() => onViewPhoto(entry)}
                    className="group flex-none rounded-sm"
                  >
                    <img
                      src={thumb}
                      alt={`The dish, ${formatDay(entry.madeOn, today)}`}
                      width={48}
                      height={48}
                      className="transition-rf size-12 rounded-sm border border-rule bg-skeleton object-cover group-hover:border-rule-strong"
                    />
                  </button>
                ) : null}
                <div className="min-w-0 flex-1">
                  <p>
                    <span className="font-semibold">{formatDay(entry.madeOn, today)}</span>
                    <span className="text-sm"> · {mine ? "You" : entry.member.displayName}</span>
                  </p>
                  {entry.note ? <p className="mt-0.5 max-w-[62ch]">{entry.note}</p> : null}
                </div>
                {mine && onChange ? (
                  <button
                    type="button"
                    className={`${SMALL_BUTTON_CLASS} flex-none`}
                    disabled={offline}
                    aria-haspopup="dialog"
                    onClick={() => setEditing({ kind: "change", entry })}
                  >
                    <Pencil aria-hidden="true" size="1.125rem" />
                    Change
                    <span className="sr-only"> the entry for {formatDay(entry.madeOn, today)}</span>
                  </button>
                ) : !mine && me.owner && onDelete ? (
                  <button
                    type="button"
                    className={`${SMALL_BUTTON_CLASS} flex-none`}
                    disabled={offline}
                    aria-haspopup="dialog"
                    onClick={() => setDeleting(entry)}
                  >
                    <Trash2 aria-hidden="true" size="1.125rem" />
                    Delete
                    <span className="sr-only">
                      {" "}
                      {entry.member.displayName}’s entry for {formatDay(entry.madeOn, today)}
                    </span>
                  </button>
                ) : null}
              </li>
            );
          })}
        </ol>
      )}
      {hidden > 0 ? (
        <div className="border-t border-rule px-4 py-2.5">
          <Button variant="quiet" onClick={() => setAll(true)}>
            Show all {entries?.length} times
          </Button>
        </div>
      ) : null}

      <MadeItSheet
        open={editing !== null}
        onClose={() => setEditing(null)}
        entry={editing?.kind === "change" ? editing.entry : undefined}
        today={today}
        photoUrl={photoUrl}
        offline={offline}
        onSave={(draft) =>
          editing?.kind === "change" && onChange
            ? onChange(editing.entry, draft)
            : onAdd
              ? onAdd(draft)
              : Promise.resolve({ ok: true })
        }
        onDelete={onDelete}
      />

      <Sheet
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title="Delete this entry?"
        footer={
          <>
            <Button variant="quiet" onClick={() => setDeleting(null)}>
              Keep it
            </Button>
            <Button
              icon={<Trash2 aria-hidden="true" size="1.25rem" />}
              busy={busy}
              onClick={() => void removeOther()}
            >
              Delete entry
            </Button>
          </>
        }
      >
        <p className="px-4 py-4">
          {deleting?.member.displayName}’s entry for{" "}
          <span className="font-semibold">{deleting ? formatDay(deleting.madeOn, today) : ""}</span>
          {deleting?.photo ? ", with its photo," : ""} will be deleted for everyone in the
          household. This cannot be undone.
        </p>
      </Sheet>
    </section>
  );
}
