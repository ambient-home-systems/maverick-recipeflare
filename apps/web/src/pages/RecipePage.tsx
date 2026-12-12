import { getRouteApi } from "@tanstack/react-router";
import { assetUrl } from "../api/assets";
import { ApiError, SignedOutError } from "../api/client";
import { outcomeOf } from "../api/outcome";
import { useDeleteRecipe, useOrganizers, useRecipe, useSetMine } from "../api/queries";
import { useOnline } from "../api/useOnline";
import type { Stock } from "../ui/stock";
import { localDay, type RecipeHousehold } from "./recipe/household";
import { RecipeViewScreen } from "./recipe/RecipeViewScreen";
import { parseScale, type Scale } from "./recipe/recipeFacts";

const route = getRouteApi("/recipes/$slug");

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

  const recipe = useRecipe(slug);
  const organizers = useOrganizers();
  const remove = useDeleteRecipe();
  const setMine = useSetMine();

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

  // The member's favorite and rating, and the household's. The made-it
  // timeline and the comments are not handed over yet (T5.4).
  const recipeId = recipe.data?.id;
  const household: RecipeHousehold | undefined = recipeId
    ? {
        today: localDay(),
        onFavorite: (favorite) =>
          outcomeOf(setMine.mutateAsync({ recipeId, change: { favorite } })),
        onRate: (rating) => outcomeOf(setMine.mutateAsync({ recipeId, change: { rating } })),
      }
    : undefined;

  const setScale = (next: Scale) =>
    navigate({
      params: { slug },
      search: next === 1 ? {} : { scale: next },
      replace: true,
    });

  return (
    <RecipeViewScreen
      recipe={recipe.data ?? null}
      problem={problem}
      onRetry={() => void recipe.refetch()}
      scale={scale}
      onScale={setScale}
      stockFor={stockFor}
      photoUrl={assetUrl}
      offline={!online}
      household={household}
      listTo="/"
      onCook={(target) =>
        navigate({
          to: "/recipes/$slug/cook",
          params: { slug: target.slug },
          search: scale === 1 ? {} : { scale },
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
