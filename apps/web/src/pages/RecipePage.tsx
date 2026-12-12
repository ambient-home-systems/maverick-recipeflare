import { standardsOf } from "@recipeflare/schema";
import { getRouteApi } from "@tanstack/react-router";
import { assetUrl } from "../api/assets";
import { ApiError, SignedOutError } from "../api/client";
import { madeItInput } from "../api/madeIt";
import { outcomeOf } from "../api/outcome";
import {
  useChangeComment,
  useChangeMadeIt,
  useComments,
  useDeleteRecipe,
  useMadeIt,
  useMe,
  useOrganizers,
  useRecipe,
  useSetMine,
  useUnits,
} from "../api/queries";
import { useOnline } from "../api/useOnline";
import type { Stock } from "../ui/stock";
import { localDay, type RecipeHousehold } from "./recipe/household";
import { RecipeViewScreen } from "./recipe/RecipeViewScreen";
import { parseScale, parseUnits, type Scale, searchOf } from "./recipe/recipeFacts";

const route = getRouteApi("/recipes/$slug");

/**
 * What a list of the household's shows: the list, null while it loads, or
 * left out when it cannot be had (no connection and no copy on the device,
 * or the server refused), so the screen shows no section that never fills.
 */
function shown<T>(query: { data: T | undefined; isError: boolean; fetchStatus: string }) {
  return query.data ?? (query.isError || query.fetchStatus === "paused" ? undefined : null);
}

/**
 * One of the household's recipes, for reading. The container: it fetches the
 * recipe the address names and hands it to the screen.
 */
export function RecipePage() {
  const { slug } = route.useParams();
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const online = useOnline();
  const scale = parseScale(search.scale);
  const units = parseUnits(search.units);

  const recipe = useRecipe(slug);
  const organizers = useOrganizers();
  // How much one of each unit is, for showing the recipe in other measures. Kept on the device.
  const unitList = useUnits();
  const remove = useDeleteRecipe();
  const setMine = useSetMine();
  const recipeId = recipe.data?.id;
  const me = useMe();
  const timeline = useMadeIt(recipeId);
  const comments = useComments(recipeId);
  const changeMade = useChangeMadeIt();
  const changeComment = useChangeComment();

  const stockFor = (categorySlug: string): Stock =>
    organizers.data?.find((entry) => entry.kind === "category" && entry.slug === categorySlug)
      ?.color ?? "plain";

  let problem: "missing" | "error" | "signedOut" | undefined;
  if (!recipe.data && recipe.fetchStatus === "paused") {
    // No connection, and this device has no copy of the recipe.
    problem = "error";
  } else if (!recipe.data && recipe.error) {
    problem =
      recipe.error instanceof ApiError && recipe.error.status === 404
        ? "missing"
        : recipe.error instanceof SignedOutError
          ? "signedOut"
          : "error";
  }

  // What the household keeps beside the recipe: the member's marks, the
  // times it was made, and the comments, each with the changes it takes.
  const household: RecipeHousehold | undefined = recipeId
    ? {
        me: me.data ? { id: me.data.id, owner: me.data.role === "owner" } : undefined,
        today: localDay(),
        timeline: shown(timeline),
        comments: shown(comments),
        onFavorite: (favorite) =>
          outcomeOf(setMine.mutateAsync({ recipeId, change: { favorite } })),
        onRate: (rating) => outcomeOf(setMine.mutateAsync({ recipeId, change: { rating } })),
        onAddMade: (draft) =>
          outcomeOf(
            madeItInput(draft).then((input) =>
              changeMade.mutateAsync({ recipeId, action: "add", input }),
            ),
          ),
        onChangeMade: (entry, draft) =>
          outcomeOf(
            madeItInput(draft).then((input) =>
              changeMade.mutateAsync({ recipeId, action: "change", id: entry.id, input }),
            ),
          ),
        onDeleteMade: (entry) =>
          outcomeOf(changeMade.mutateAsync({ recipeId, action: "delete", id: entry.id })),
        onAddComment: (text) =>
          outcomeOf(changeComment.mutateAsync({ recipeId, action: "add", input: { text } })),
        onChangeComment: (comment, text) =>
          outcomeOf(
            changeComment.mutateAsync({
              recipeId,
              action: "change",
              id: comment.id,
              input: { text },
            }),
          ),
        onDeleteComment: (comment) =>
          outcomeOf(changeComment.mutateAsync({ recipeId, action: "delete", id: comment.id })),
      }
    : undefined;

  const setScale = (next: Scale) =>
    navigate({ params: { slug }, search: searchOf(next, units), replace: true });

  return (
    <RecipeViewScreen
      recipe={recipe.data ?? null}
      problem={problem}
      onRetry={() => void recipe.refetch()}
      scale={scale}
      onScale={setScale}
      units={units}
      onUnits={(next) =>
        navigate({ params: { slug }, search: searchOf(scale, next), replace: true })
      }
      standardOf={unitList.data ? standardsOf(unitList.data) : undefined}
      stockFor={stockFor}
      photoUrl={assetUrl}
      offline={!online}
      household={household}
      listTo="/"
      onPrint={() => window.print()}
      onCook={(target) =>
        navigate({
          to: "/recipes/$slug/cook",
          params: { slug: target.slug },
          search: searchOf(scale, units),
        })
      }
      onEdit={(target) =>
        navigate({ to: "/recipes/$slug/edit", params: { slug: target.slug }, search: {} })
      }
      onDelete={(target) =>
        remove.mutate(target, { onSuccess: () => navigate({ to: "/", search: {} }) })
      }
      deleting={remove.isPending}
      deleteFailed={remove.isError}
    />
  );
}
