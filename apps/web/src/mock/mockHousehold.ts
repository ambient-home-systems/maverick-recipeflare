import {
  type Asset,
  type MadeIt,
  newId,
  type Recipe,
  type RecipeComment,
} from "@recipeflare/schema";
import {
  FIXTURE_TODAY,
  fixtureComments,
  fixtureHousemate,
  fixtureMember,
  fixtureTimelines,
} from "@recipeflare/schema/fixtures";
import { useEffect, useMemo, useState } from "react";
import type { MadeItDraft, Outcome, RecipeHousehold } from "../pages/recipe/household";

/**
 * The household's marks, timeline and comments for a mock recipe, kept in the
 * page so that every action can be tried. Nothing is sent anywhere. "Refused"
 * answers every change with the words a dropped connection gets.
 */

const REFUSED: Outcome = {
  ok: false,
  message: "That could not be saved. Check the connection and try again; nothing has changed.",
};

/** As long as a real change takes on a good connection, so the busy state can be seen. */
const wait = () => new Promise((resolve) => setTimeout(resolve, 350));

export function useMockHousehold(
  found: Recipe | undefined,
  { asHousemate = false, refused = false }: { asHousemate?: boolean; refused?: boolean } = {},
) {
  const member = asHousemate ? fixtureHousemate : fixtureMember;
  const name = { id: member.id, displayName: member.displayName };
  const slug = found?.slug ?? "";

  const [marks, setMarks] = useState(() => found && pick(found));
  const [timeline, setTimeline] = useState<MadeIt[]>(() => fixtureTimelines[slug] ?? []);
  const [comments, setComments] = useState<RecipeComment[]>(() => fixtureComments[slug] ?? []);
  // Photos chosen on this device, by the ID the mock gave them.
  const [chosen] = useState(() => new Map<string, string>());

  // Another recipe, or the same one seen by someone else, starts again from the fixtures.
  useEffect(() => {
    setMarks(found && pick(found, asHousemate));
    setTimeline(fixtureTimelines[slug] ?? []);
    setComments(fixtureComments[slug] ?? []);
  }, [found, slug, asHousemate]);

  const answer = async (change: () => void): Promise<Outcome> => {
    await wait();
    if (refused) {
      return REFUSED;
    }
    change();
    return { ok: true };
  };

  const photoOf = (draft: MadeItDraft): Asset | null => {
    if (!draft.photo) {
      return null;
    }
    if (draft.photo.kind === "kept") {
      return draft.photo.asset;
    }
    const id = newId();
    chosen.set(id, draft.photo.url);
    return {
      id,
      role: "made",
      position: 0,
      contentType: draft.photo.file.type || "image/jpeg",
      sizeBytes: draft.photo.file.size,
      width: null,
      height: null,
      hasVariants: false,
      originalFilename: null,
      createdAt: new Date().toISOString(),
    };
  };

  const recipe = useMemo(
    () => (found && marks ? { ...found, ...marks, lastMade: timeline[0]?.madeOn ?? null } : found),
    [found, marks, timeline],
  );

  const household: RecipeHousehold = {
    me: { id: member.id, owner: member.role === "owner" },
    today: FIXTURE_TODAY,
    timeline,
    comments,
    onFavourite: (favourite) =>
      answer(() => setMarks((now) => now && { ...now, mine: { ...now.mine, favourite } })),
    onRate: (rating) =>
      answer(() =>
        setMarks((now) => {
          if (!now) {
            return now;
          }
          // The household's average, worked out again with this member's new rating.
          const others = now.ratings.count - (now.mine.rating === null ? 0 : 1);
          const otherSum = (now.ratings.average ?? 0) * now.ratings.count - (now.mine.rating ?? 0);
          const count = others + (rating === null ? 0 : 1);
          const average =
            count === 0 ? null : Math.round(((otherSum + (rating ?? 0)) / count) * 10) / 10;
          return { ...now, mine: { ...now.mine, rating }, ratings: { average, count } };
        }),
      ),
    onAddMade: (draft) =>
      answer(() => {
        const at = new Date().toISOString();
        const entry: MadeIt = {
          id: newId(),
          recipeId: found?.id ?? "",
          member: name,
          madeOn: draft.madeOn,
          note: draft.note,
          photo: photoOf(draft),
          createdAt: at,
          updatedAt: at,
        };
        setTimeline((now) =>
          [entry, ...now].sort(
            (a, b) => b.madeOn.localeCompare(a.madeOn) || b.createdAt.localeCompare(a.createdAt),
          ),
        );
      }),
    onChangeMade: (entry, draft) =>
      answer(() =>
        setTimeline((now) =>
          now
            .map((one) =>
              one.id === entry.id
                ? { ...one, madeOn: draft.madeOn, note: draft.note, photo: photoOf(draft) }
                : one,
            )
            .sort(
              (a, b) => b.madeOn.localeCompare(a.madeOn) || b.createdAt.localeCompare(a.createdAt),
            ),
        ),
      ),
    onDeleteMade: (entry) =>
      answer(() => setTimeline((now) => now.filter((one) => one.id !== entry.id))),
    onAddComment: (text) =>
      answer(() => {
        const at = new Date().toISOString();
        setComments((now) => [
          ...now,
          {
            id: newId(),
            recipeId: found?.id ?? "",
            member: name,
            text,
            createdAt: at,
            updatedAt: at,
          },
        ]);
      }),
    onChangeComment: (comment, text) =>
      answer(() =>
        setComments((now) =>
          now.map((one) =>
            one.id === comment.id ? { ...one, text, updatedAt: new Date().toISOString() } : one,
          ),
        ),
      ),
    onDeleteComment: (comment) =>
      answer(() => setComments((now) => now.filter((one) => one.id !== comment.id))),
  };

  return { recipe, household, chosenPhoto: (asset: Asset) => chosen.get(asset.id) };
}

/** A recipe's marks. Seen by Alex, the stars and the heart are Alex's: none, in the fixtures. */
function pick(recipe: Recipe, asHousemate = false): Pick<Recipe, "mine" | "ratings" | "lastMade"> {
  return {
    mine: asHousemate ? { favourite: false, rating: null } : recipe.mine,
    ratings: recipe.ratings,
    lastMade: recipe.lastMade,
  };
}
