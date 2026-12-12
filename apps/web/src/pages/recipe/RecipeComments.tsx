import { LIMITS, type RecipeComment } from "@recipeflare/schema";
import { Pencil, Send, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button, SMALL_BUTTON_CLASS } from "../../ui/Button";
import { TextArea } from "../../ui/Field";
import { Notice } from "../../ui/Notice";
import { SectionHead } from "../../ui/SectionHead";
import { Sheet } from "../../ui/Sheet";
import { formatDay, type Outcome } from "./household";

type Open =
  | { kind: "change"; comment: RecipeComment }
  | { kind: "delete"; comment: RecipeComment }
  | null;

const tooLong = (text: string) =>
  text.trim().length > LIMITS.commentLength
    ? `A comment is at most ${LIMITS.commentLength.toLocaleString("en")} characters.`
    : undefined;

/**
 * The household's comments on a recipe, oldest first, as a conversation reads,
 * each signed and dated; then a box to add one. Comments are not part of the
 * recipe: they are not printed, shared or searched. A member changes or
 * deletes their own; the owner may delete any.
 */
export function RecipeComments({
  comments,
  me,
  today,
  onAdd,
  onChange,
  onDelete,
  offline = false,
}: {
  comments: RecipeComment[] | null;
  me: { id: string; owner: boolean };
  today: string;
  onAdd?: (text: string) => Promise<Outcome>;
  onChange?: (comment: RecipeComment, text: string) => Promise<Outcome>;
  onDelete?: (comment: RecipeComment) => Promise<Outcome>;
  offline?: boolean;
}) {
  const [text, setText] = useState("");
  const [adding, setAdding] = useState(false);
  const [addProblem, setAddProblem] = useState<string | null>(null);
  const [open, setOpen] = useState<Open>(null);
  const [edit, setEdit] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const [empty, setEmpty] = useState(false);
  const add = async () => {
    if (!onAdd || tooLong(text)) {
      return;
    }
    // An empty box is refused under it, rather than graying the button out.
    if (text.trim() === "") {
      setEmpty(true);
      return;
    }
    setAdding(true);
    setAddProblem(null);
    const outcome = await onAdd(text.trim());
    setAdding(false);
    if (outcome.ok) {
      setText("");
    } else {
      setAddProblem(outcome.message);
    }
  };

  const finish = async (change: () => Promise<Outcome>) => {
    setBusy(true);
    setProblem(null);
    const outcome = await change();
    setBusy(false);
    if (outcome.ok) {
      setOpen(null);
    } else {
      setProblem(outcome.message);
    }
  };

  const editProblem = tooLong(edit);

  return (
    <section aria-labelledby="comments-heading">
      <SectionHead id="comments-heading" title="Comments" />
      {comments === null ? (
        <ul aria-hidden="true" data-testid="comments-skeleton">
          {["a", "b"].map((row) => (
            <li key={row} className="grid gap-2 border-t border-rule px-4 py-3">
              <span className="skeleton h-3 w-1/4" />
              <span className="skeleton h-4 w-4/5" />
            </li>
          ))}
        </ul>
      ) : comments.length === 0 ? (
        <p className="border-t border-rule px-4 py-3">
          No comments yet.
          {onAdd && !offline
            ? " Say what you would change next time, for the others who cook it."
            : ""}
        </p>
      ) : comments.length > 0 ? (
        <ul aria-label="Comments">
          {comments.map((comment) => {
            const mine = comment.member.id === me.id;
            const changed = comment.updatedAt.slice(0, 16) !== comment.createdAt.slice(0, 16);
            return (
              <li
                key={comment.id}
                className="flex items-start gap-3 border-t border-rule px-4 py-3"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm">
                    <span className="font-semibold">
                      {mine ? "You" : comment.member.displayName}
                    </span>
                    {" · "}
                    {formatDay(comment.createdAt, today)}
                    {changed ? " · changed" : ""}
                  </p>
                  <p className="mt-0.5 max-w-[62ch] whitespace-pre-line [overflow-wrap:anywhere]">
                    {comment.text}
                  </p>
                </div>
                {mine && onChange ? (
                  <button
                    type="button"
                    className={`${SMALL_BUTTON_CLASS} flex-none`}
                    disabled={offline}
                    aria-haspopup="dialog"
                    onClick={() => {
                      setEdit(comment.text);
                      setProblem(null);
                      setOpen({ kind: "change", comment });
                    }}
                  >
                    <Pencil aria-hidden="true" size="1.125rem" />
                    Change
                    <span className="sr-only"> your comment</span>
                  </button>
                ) : !mine && me.owner && onDelete ? (
                  <button
                    type="button"
                    className={`${SMALL_BUTTON_CLASS} flex-none`}
                    disabled={offline}
                    aria-haspopup="dialog"
                    onClick={() => {
                      setProblem(null);
                      setOpen({ kind: "delete", comment });
                    }}
                  >
                    <Trash2 aria-hidden="true" size="1.125rem" />
                    Delete
                    <span className="sr-only"> {comment.member.displayName}’s comment</span>
                  </button>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}

      {onAdd ? (
        offline ? (
          <p className="border-t border-rule px-4 py-3">Comments need a connection.</p>
        ) : (
          <div className="border-t border-rule px-4 py-3">
            <TextArea
              label="Add a comment"
              rows={2}
              value={text}
              error={addProblem ?? (empty ? "Write the comment first." : tooLong(text))}
              onChange={(value) => {
                setText(value);
                setEmpty(false);
              }}
            />
            <div className="mt-2 flex justify-end">
              <Button
                icon={<Send aria-hidden="true" size="1.25rem" />}
                busy={adding}
                onClick={() => void add()}
              >
                Post comment
              </Button>
            </div>
          </div>
        )
      ) : null}

      <Sheet
        open={open !== null}
        onClose={() => setOpen(null)}
        title={open?.kind === "delete" ? "Delete this comment?" : "Change your comment"}
        footer={
          open?.kind === "delete" ? (
            <>
              <Button variant="quiet" onClick={() => setOpen(null)}>
                Keep it
              </Button>
              <Button
                icon={<Trash2 aria-hidden="true" size="1.25rem" />}
                busy={busy}
                onClick={() => onDelete && open && void finish(() => onDelete(open.comment))}
              >
                Delete comment
              </Button>
            </>
          ) : (
            <>
              {onDelete ? (
                <Button
                  variant="quiet"
                  className="mr-auto"
                  icon={<Trash2 aria-hidden="true" size="1.25rem" />}
                  disabled={busy}
                  onClick={() => open && setOpen({ kind: "delete", comment: open.comment })}
                >
                  Delete
                </Button>
              ) : null}
              <Button
                busy={busy}
                disabled={edit.trim() === "" || editProblem !== undefined}
                onClick={() =>
                  onChange && open && void finish(() => onChange(open.comment, edit.trim()))
                }
              >
                Save
              </Button>
            </>
          )
        }
      >
        {problem ? <Notice problem>{problem}</Notice> : null}
        {open?.kind === "delete" ? (
          <p className="px-4 py-4">
            {open.comment.member.id === me.id
              ? "Your comment"
              : `${open.comment.member.displayName}’s comment`}{" "}
            will be deleted for everyone in the household. This cannot be undone.
          </p>
        ) : (
          <div className="px-4 py-4">
            <TextArea
              label="Comment"
              rows={3}
              value={edit}
              error={editProblem}
              onChange={setEdit}
            />
          </div>
        )}
      </Sheet>
    </section>
  );
}
