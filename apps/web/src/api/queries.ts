import {
  AiLogResponse,
  AiModelsResponse,
  type CommentInput,
  CommentListResponse,
  CompareResponse,
  Cookbook,
  type CookbookInput,
  CookbookListResponse,
  DeviceCreated,
  FoodListResponse,
  ImportDetail,
  ImportJob,
  ImportListResponse,
  ImportReport,
  type InviteCreate,
  InviteCreated,
  InviteListResponse,
  LabelListResponse,
  LinkCheck,
  MadeIt,
  type MadeItInput,
  MadeItListResponse,
  MemberListResponse,
  MemberSummary,
  type MemberUpdate,
  MeResponse,
  type MineInput,
  MineResponse,
  MySignIn,
  OrganizerListResponse,
  RECIPES_PER_PAGE,
  ReadIngredientsResponse,
  Recipe,
  RecipeComment,
  RecipeListResponse,
  type RecipeSort,
  UnitListResponse,
} from "@recipeflare/schema";
import {
  keepPreviousData,
  QueryClient,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { ApiError, api, fetchMe, SignedOutError } from "./client";
import { fetchAuthState, fetchInvite } from "./passkeys";

/**
 * The app's cache of what the API has said. A request that failed because the
 * session ran out, or because the API refused it, is not tried again: the
 * answer would be the same. One that never arrived is tried once more.
 */
export function createQueryClient(): QueryClient {
  const client = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        retry: (failures, error) =>
          !(error instanceof SignedOutError) && !(error instanceof ApiError) && failures < 1,
      },
    },
  });
  // Recipes, their timelines and comments, and the household's lists are
  // the device's copy for offline use, so they are never dropped for being
  // unused. A recipe that is gone is dropped by the copy itself (`sync.ts`).
  client.setQueryDefaults(["recipes", "one"], { gcTime: Number.POSITIVE_INFINITY });
  client.setQueryDefaults(["lists"], { gcTime: Number.POSITIVE_INFINITY });
  client.setQueryDefaults(["household"], { gcTime: Number.POSITIVE_INFINITY });
  return client;
}

/** What the list is asked for. Categories, tags and tools by slug; foods by ID. */
export type RecipeListRequest = {
  q: string;
  category: string | null;
  tags: string[];
  tools: string[];
  foodIds: string[];
  /** Only the asking member's favorites. */
  favorites: boolean;
  /** Only recipes the household rated, on average, at least this. */
  minRating: number | null;
  sort: RecipeSort;
};

function listPath(request: RecipeListRequest, page: number): string {
  const params = new URLSearchParams();
  if (request.q) {
    params.set("q", request.q);
  }
  if (request.category) {
    params.set("category", request.category);
  }
  if (request.tags.length > 0) {
    params.set("tags", request.tags.join(","));
  }
  if (request.tools.length > 0) {
    params.set("tools", request.tools.join(","));
  }
  if (request.foodIds.length > 0) {
    params.set("foods", request.foodIds.join(","));
  }
  if (request.favorites) {
    params.set("favorites", "1");
  }
  if (request.minRating !== null) {
    params.set("minRating", String(request.minRating));
  }
  params.set("sort", request.sort);
  params.set("page", String(page));
  params.set("perPage", String(RECIPES_PER_PAGE));
  return `/recipes?${params}`;
}

/**
 * The recipe list, thirty at a time. While a new search is on its way the
 * previous results stay on screen, so the list does not blink as someone types.
 */
export function useRecipeList(request: RecipeListRequest, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: ["recipes", "list", request],
    queryFn: ({ pageParam, signal }) =>
      api(listPath(request, pageParam), { schema: RecipeListResponse, signal }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.page * last.perPage < last.total ? last.page + 1 : undefined),
    placeholderData: keepPreviousData,
    enabled,
  });
}

/** Every category, tag and tool, with how many recipes use each. */
export function useOrganizers() {
  return useQuery({
    queryKey: ["lists", "organizers"],
    queryFn: ({ signal }) => api("/organizers", { schema: OrganizerListResponse, signal }),
    select: (data) => data.items,
  });
}

/** Every food, with how many recipes use each. */
export function useFoods() {
  return useQuery({
    queryKey: ["lists", "foods"],
    queryFn: ({ signal }) => api("/foods", { schema: FoodListResponse, signal }),
    select: (data) => data.items,
  });
}

/** Every unit, with how many recipes use each. */
export function useUnits() {
  return useQuery({
    queryKey: ["lists", "units"],
    queryFn: ({ signal }) => api("/units", { schema: UnitListResponse, signal }),
    select: (data) => data.items,
  });
}

/** One recipe, by its slug or its ID. */
export function useRecipe(idOrSlug: string) {
  return useQuery({
    queryKey: ["recipes", "one", idOrSlug],
    queryFn: ({ signal }) =>
      api(`/recipes/${encodeURIComponent(idOrSlug)}`, { schema: Recipe, signal }),
  });
}

/**
 * Deletes a recipe. Afterwards nothing the cache holds about recipes can be
 * trusted: the lists are fetched again, and the recipe itself is forgotten.
 */
export function useDeleteRecipe() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (recipe: { id: string; slug: string }) =>
      api(`/recipes/${recipe.id}`, { method: "DELETE" }),
    onSuccess: (_nothing, recipe) => {
      queryClient.removeQueries({ queryKey: ["recipes", "one", recipe.slug] });
      queryClient.removeQueries({ queryKey: ["recipes", "one", recipe.id] });
      // Its timeline and its comments went with it.
      queryClient.removeQueries({ queryKey: ["household", "made", recipe.id] });
      queryClient.removeQueries({ queryKey: ["household", "comments", recipe.id] });
      // The use counts on organizers and foods have changed too.
      return queryClient.invalidateQueries();
    },
  });
}

/**
 * Sets the asking member's favorite or rating on a recipe. The answer is the
 * recipe's marks as they now stand, written into every copy of the recipe
 * the cache holds; the list is fetched again, as it filters and sorts by them.
 */
export function useSetMine() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ recipeId, change }: { recipeId: string; change: MineInput }) =>
      api(`/recipes/${recipeId}/mine`, { method: "PUT", body: change, schema: MineResponse }),
    onSuccess: (marks, { recipeId }) => {
      queryClient.setQueriesData<Recipe>({ queryKey: ["recipes", "one"] }, (recipe) =>
        recipe?.id === recipeId ? { ...recipe, mine: marks.mine, ratings: marks.ratings } : recipe,
      );
      return queryClient.invalidateQueries({ queryKey: ["recipes", "list"] });
    },
  });
}

/**
 * Who is signed in, and whether they are the owner. One of the lists, so the
 * device keeps it and the timeline and the comments know whose is whose offline.
 */
export function useMe() {
  return useQuery({
    queryKey: ["lists", "me"],
    queryFn: ({ signal }) => api("/me", { schema: MeResponse, signal }),
    select: (data) => data.member,
  });
}

/** The times a recipe was made, newest first. Kept on the device, as the recipe is. */
export function useMadeIt(recipeId: string | undefined) {
  return useQuery({
    queryKey: ["household", "made", recipeId],
    queryFn: ({ signal }) =>
      api(`/recipes/${recipeId}/made`, { schema: MadeItListResponse, signal }),
    select: (data) => data.items,
    enabled: recipeId !== undefined,
  });
}

/** A recipe's comments, oldest first. Kept on the device, as the recipe is. */
export function useComments(recipeId: string | undefined) {
  return useQuery({
    queryKey: ["household", "comments", recipeId],
    queryFn: ({ signal }) =>
      api(`/recipes/${recipeId}/comments`, { schema: CommentListResponse, signal }),
    select: (data) => data.items,
    enabled: recipeId !== undefined,
  });
}

/** An entry of the timeline added, changed or deleted. */
export type MadeItChange =
  | { recipeId: string; action: "add"; input: MadeItInput }
  | { recipeId: string; action: "change"; id: string; input: MadeItInput }
  | { recipeId: string; action: "delete"; id: string };

/**
 * Changes the timeline. Afterwards the timeline is fetched again, and so are
 * the recipe, whose last made may have moved, and the list, which sorts by it.
 */
export function useChangeMadeIt() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (change: MadeItChange) =>
      change.action === "add"
        ? api(`/recipes/${change.recipeId}/made`, {
            method: "POST",
            body: change.input,
            schema: MadeIt,
          })
        : change.action === "change"
          ? api(`/made/${change.id}`, { method: "PUT", body: change.input, schema: MadeIt })
          : api(`/made/${change.id}`, { method: "DELETE" }),
    onSuccess: (_answer, change) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["household", "made", change.recipeId] }),
        queryClient.invalidateQueries({ queryKey: ["recipes", "one"] }),
        queryClient.invalidateQueries({ queryKey: ["recipes", "list"] }),
      ]),
  });
}

/** A comment added, changed or deleted. */
export type CommentChange =
  | { recipeId: string; action: "add"; input: CommentInput }
  | { recipeId: string; action: "change"; id: string; input: CommentInput }
  | { recipeId: string; action: "delete"; id: string };

/** Changes a recipe's comments, which are then fetched again. */
export function useChangeComment() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (change: CommentChange) =>
      change.action === "add"
        ? api(`/recipes/${change.recipeId}/comments`, {
            method: "POST",
            body: change.input,
            schema: RecipeComment,
          })
        : change.action === "change"
          ? api(`/comments/${change.id}`, {
              method: "PUT",
              body: change.input,
              schema: RecipeComment,
            })
          : api(`/comments/${change.id}`, { method: "DELETE" }),
    onSuccess: (_answer, change) =>
      queryClient.invalidateQueries({ queryKey: ["household", "comments", change.recipeId] }),
  });
}

/**
 * The household's cookbooks, in their order. They are one of the lists, so
 * the device keeps them and they show with no connection.
 */
export function useCookbooks() {
  return useQuery({
    queryKey: ["lists", "cookbooks"],
    queryFn: ({ signal }) => api("/cookbooks", { schema: CookbookListResponse, signal }),
    select: (data) => data.items,
  });
}

/** Saves a cookbook for the whole household. It goes at the end of the line. */
export function useSaveCookbook() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: CookbookInput) =>
      api("/cookbooks", { method: "POST", body: input, schema: Cookbook }),
    onSuccess: (book) => {
      // The list can open it at once, before the cookbooks are fetched again.
      queryClient.setQueryData<CookbookListResponse>(["lists", "cookbooks"], (now) =>
        now ? { items: [...now.items.filter((item) => item.id !== book.id), book] } : now,
      );
      return queryClient.invalidateQueries({ queryKey: ["lists", "cookbooks"] });
    },
  });
}

/** Every label, in the household's own order, with how many foods have each. */
export function useLabels() {
  return useQuery({
    queryKey: ["lists", "labels"],
    queryFn: ({ signal }) => api("/labels", { schema: LabelListResponse, signal }),
    select: (data) => data.items,
  });
}

/** A change to one of the household's lists: an entry added, changed or deleted. */
export type ListChange = {
  list: "organizers" | "foods" | "units" | "labels";
  method: "POST" | "PUT" | "DELETE";
  /** The entry changed or deleted. Left out when adding. */
  id?: string;
  body?: unknown;
};

/**
 * Changes one of the lists. A name shows on every recipe that uses it, and the
 * use counts follow recipes, so afterwards everything the cache holds is fetched again.
 */
export function useChangeList() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (change: ListChange) =>
      api(`/${change.list}${change.id ? `/${change.id}` : ""}`, {
        method: change.method,
        body: change.body,
      }),
    onSuccess: () => queryClient.invalidateQueries(),
  });
}

/** How often the list asks after imports while one is still being read. */
export const IMPORT_POLL_MS = 2000;

const isWorking = (job: ImportJob) => job.status === "queued" || job.status === "running";

/**
 * The imports a person still has to wait for or deal with. While any is being
 * read the list is asked for again every two seconds, so its progress shows
 * without a reload; once none is, the asking stops.
 */
export function useImports() {
  return useQuery({
    queryKey: ["imports"],
    queryFn: ({ signal }) => api("/imports", { schema: ImportListResponse, signal }),
    select: (data) => data.items,
    refetchInterval: (query) => (query.state.data?.items.some(isWorking) ? IMPORT_POLL_MS : false),
  });
}

/**
 * What the household already has of a link: a recipe from it, or an import of
 * it in the list. Asked by the shared page before anything is imported.
 */
export function useLinkCheck(url: string | null) {
  return useQuery({
    queryKey: ["imports", "link", url],
    queryFn: ({ signal }) =>
      api(`/imports/link?${new URLSearchParams({ url: url ?? "" })}`, {
        schema: LinkCheck,
        signal,
      }),
    enabled: url !== null,
    retry: false,
  });
}

/** One import, with the recipe the household already has from the same link, for review. */
export function useImport(id: string) {
  return useQuery({
    queryKey: ["imports", "one", id],
    queryFn: ({ signal }) => api(`/imports/${id}`, { schema: ImportDetail, signal }),
  });
}

/**
 * The import report: each saved import and how it was changed in review. While
 * a card is being run again under another profile it is asked for again, as
 * the list of imports is while one is being read.
 */
export function useImportReport() {
  return useQuery({
    queryKey: ["imports", "report"],
    queryFn: ({ signal }) => api("/imports/report", { schema: ImportReport, signal }),
    refetchInterval: (query) =>
      query.state.data?.cards.some((card) =>
        card.comparisons.some((run) => run.status === "queued" || run.status === "running"),
      )
        ? IMPORT_POLL_MS
        : false,
  });
}

/** The log of AI calls of the last thirty days, added up: how long each job takes, and what failed. */
export function useAiLog() {
  return useQuery({
    queryKey: ["ai", "log"],
    queryFn: ({ signal }) => api("/ai/log", { schema: AiLogResponse, signal }),
  });
}

/** The sets of AI models there are, and the one in use. */
export function useAiModels() {
  return useQuery({
    queryKey: ["ai", "models"],
    queryFn: ({ signal }) => api("/ai/models", { schema: AiModelsResponse, signal }),
  });
}

/** Chooses the set of models the app uses from now on. The answer is the choice as it now stands. */
export function useChooseAiModels() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (profile: string) =>
      api("/ai/models", { method: "PUT", body: { profile }, schema: AiModelsResponse }),
    onSuccess: (models) => queryClient.setQueryData(["ai", "models"], models),
  });
}

/** Runs the saved cards again under another profile. The report shows the runs from then on. */
export function useCompare() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (profile: string) =>
      api("/imports/compare", { method: "POST", body: { profile }, schema: CompareResponse }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["imports", "report"] }),
  });
}

/** What an import starts from: a link, a page a browser sent, text pasted in, or a photographed card. */
export type StartImport =
  // With `page`, the cook's browser has already read the page and the server does not fetch it.
  | {
      kind: "url";
      url: string;
      page?: { siteName: string | null; blocks: string[]; text?: string | null };
    }
  | { kind: "text"; text: string }
  // One photographed card: its sides, front first, already uploaded.
  | { kind: "photo"; photos: string[]; card?: number };

/**
 * Asks a model to read ingredient lines the rules could not. Nothing is kept
 * by it and nothing it answers is stale later, so it touches no cached data.
 */
export function useReadLines() {
  return useMutation({
    mutationFn: (lines: string[]) =>
      api("/ai/ingredients", { method: "POST", body: { lines }, schema: ReadIngredientsResponse }),
  });
}

/** Starts an import. The list shows it from then on. */
export function useStartImport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (request: StartImport) =>
      api("/imports", { method: "POST", body: request, schema: ImportJob }),
    onSuccess: (job) => {
      // The row is there the moment the list opens, without waiting for a fetch.
      queryClient.setQueryData<ImportListResponse>(["imports"], (now) => ({
        items: [job, ...(now?.items ?? []).filter((item) => item.id !== job.id)],
      }));
      return queryClient.invalidateQueries({ queryKey: ["imports"] });
    },
  });
}

/** Tries a failed import again, has one translated, or removes one. Whichever, the imports are fetched again. */
export function useChangeImport() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (change: { id: string; action: "retry" | "translate" | "by-hand" | "remove" }) =>
      change.action === "remove"
        ? api(`/imports/${change.id}`, { method: "DELETE" })
        : // Trying a failed import again, sending a draft in review back to be
          // translated, or handing a failed one over to be typed in by hand.
          api(`/imports/${change.id}/${change.action}`, { method: "POST", schema: ImportJob }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["imports"] }),
  });
}

// --- Sign-in (docs/sign-in-plan.md) ---

/**
 * How this install signs people in: with passkeys, with device tokens, and whether
 * it is set up. Anyone may ask; it changes only with a deploy or the first setup.
 * Never kept on the device: offline, the app goes on as it was.
 */
export function useAuthState(enabled = true) {
  return useQuery({
    queryKey: ["auth", "state"],
    queryFn: ({ signal }) => fetchAuthState(signal),
    staleTime: 5 * 60_000,
    enabled,
  });
}

/**
 * Who is signed in on this device right now, asked of the server: `null` for
 * nobody. Unlike `useMe()`, never answered from the copy kept on the device.
 */
export function useSignedInMember() {
  return useQuery({
    queryKey: ["auth", "me"],
    queryFn: ({ signal }) => fetchMe(signal),
  });
}

/** What an invite says, by its token: `null` for one that has ended. */
export function useInvite(token: string) {
  return useQuery({
    queryKey: ["auth", "invite", token],
    queryFn: ({ signal }) => fetchInvite(token, signal),
    enabled: token !== "",
    staleTime: Number.POSITIVE_INFINITY,
  });
}

/** The signed-in member's passkeys, device tokens and sessions. Not kept on the device. */
export function useMySignIn() {
  return useQuery({
    queryKey: ["me", "sign-in"],
    queryFn: ({ signal }) => api("/me/sign-in", { schema: MySignIn, signal }),
  });
}

/** Changes to the member's own sign-in, each of which makes their list stale. */
export function useChangeMySignIn() {
  const queryClient = useQueryClient();
  const settled = () => queryClient.invalidateQueries({ queryKey: ["me", "sign-in"] });
  return {
    renamePasskey: useMutation({
      mutationFn: ({ id, name }: { id: string; name: string }) =>
        api(`/me/passkeys/${encodeURIComponent(id)}`, { method: "PATCH", body: { name } }),
      onSettled: settled,
    }),
    removePasskey: useMutation({
      mutationFn: (id: string) =>
        api(`/me/passkeys/${encodeURIComponent(id)}`, { method: "DELETE" }),
      onSettled: settled,
    }),
    makeDevice: useMutation({
      mutationFn: (name: string) =>
        api("/me/devices", { method: "POST", body: { name }, schema: DeviceCreated }),
      onSettled: settled,
    }),
    removeDevice: useMutation({
      mutationFn: (id: string) =>
        api(`/me/devices/${encodeURIComponent(id)}`, { method: "DELETE" }),
      onSettled: settled,
    }),
    /** Marks the list stale after a change made outside these: a passkey added. */
    settled,
  };
}

/** The household's members, as the owner sees them. Not kept on the device. */
export function useMembers(enabled = true) {
  return useQuery({
    queryKey: ["members"],
    queryFn: ({ signal }) => api("/members", { schema: MemberListResponse, signal }),
    select: (data) => data.items,
    enabled,
  });
}

/** The invites still open, as the owner sees them. Not kept on the device. */
export function useInvites(enabled = true) {
  return useQuery({
    queryKey: ["invites"],
    queryFn: ({ signal }) => api("/invites", { schema: InviteListResponse, signal }),
    select: (data) => data.items,
    enabled,
  });
}

/** The owner's changes to members and invites. */
export function useChangeMembers() {
  const queryClient = useQueryClient();
  const members = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["members"] }),
      // The owner may have renamed themselves, and invites name the member they are for.
      queryClient.invalidateQueries({ queryKey: ["lists", "me"] }),
      queryClient.invalidateQueries({ queryKey: ["invites"] }),
    ]);
  const invites = () => queryClient.invalidateQueries({ queryKey: ["invites"] });
  return {
    update: useMutation({
      mutationFn: ({ id, change }: { id: string; change: MemberUpdate }) =>
        api(`/members/${encodeURIComponent(id)}`, {
          method: "PATCH",
          body: change,
          schema: MemberSummary,
        }),
      onSettled: members,
    }),
    signOut: useMutation({
      mutationFn: (id: string) =>
        api(`/members/${encodeURIComponent(id)}/sign-out`, { method: "POST", body: {} }),
      onSettled: members,
    }),
    invite: useMutation({
      mutationFn: (invite: InviteCreate) =>
        api("/invites", { method: "POST", body: invite, schema: InviteCreated }),
      onSettled: invites,
    }),
    cancelInvite: useMutation({
      mutationFn: (id: string) => api(`/invites/${encodeURIComponent(id)}`, { method: "DELETE" }),
      onSettled: invites,
    }),
  };
}
