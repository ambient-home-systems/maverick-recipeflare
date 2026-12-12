import {
  type Asset,
  type AssetRole,
  ConflictBody,
  DuplicateBody,
  FoodEntry,
  OrganizerEntry,
  type OrganizerKind,
  Recipe,
  type RecipeInput,
  UnitEntry,
} from "@recipeflare/schema";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { z } from "zod";
import { uploadAsset } from "./assets";
import { ApiError, api } from "./client";

/** A unit or an organizer made in a picker. It exists only in the editor until the recipe is saved. */
export type PendingUnit = { id: string; name: string };
export type PendingOrganizer = { id: string; kind: OrganizerKind; name: string };

export type SaveRequest = {
  /**
   * A new recipe, or the recipe being changed and the version the editor's
   * copy was made from. A new recipe saved from review names the import it
   * confirms; the server completes the import in the same save.
   */
  target: { create: true; importJobId?: string } | { create: false; id: string; version: number };
  input: RecipeInput;
  /** Ingredient lines waiting for a food that does not exist yet: line ID to food name. */
  newFoodByLine: Record<string, string>;
  pendingUnits: readonly PendingUnit[];
  pendingOrganizers: readonly PendingOrganizer[];
  /**
   * The recipe's photos, card sides and attachments as the editor has them, in
   * order. Left out, the save leaves the recipe's assets as they are.
   */
  assets?: readonly Pick<Asset, "id" | "role">[];
  /** Photos added in the editor and not sent yet, by the ID the editor gave each. */
  pendingPhotos?: ReadonlyMap<string, File>;
  /**
   * Photos already sent, by the editor's ID. The caller keeps this between
   * tries, so a save that failed part-way does not send a photo twice.
   */
  sentPhotos?: Map<string, Asset>;
};

/** A photo could not be sent. `name` is the file's, for saying which. */
export class PhotoNotSentError extends Error {
  readonly fileName: string;

  constructor(fileName: string, cause: unknown) {
    super(`Could not send ${fileName}`, { cause });
    this.name = "PhotoNotSentError";
    this.fileName = fileName;
  }
}

/** Sends the photos the recipe still has and the server does not, and gives each its stored asset. */
async function sendPhotos(request: SaveRequest): Promise<Map<string, Asset>> {
  const sent = request.sentPhotos ?? new Map<string, Asset>();
  for (const asset of request.assets ?? []) {
    const file = request.pendingPhotos?.get(asset.id);
    if (!file || sent.has(asset.id)) {
      continue;
    }
    // The role is settled by the save; any picture role does for the upload.
    const role: AssetRole = asset.role === "attachment" ? "attachment" : "photo";
    try {
      sent.set(asset.id, await uploadAsset(file, role));
    } catch (error) {
      throw new PhotoNotSentError(file.name, error);
    }
  }
  return sent;
}

/**
 * Creates an entry of one of the household's lists, or finds the one that
 * already has the name. Either way the answer is the ID to use, which is what
 * makes a save that is tried a second time land in the same place.
 */
async function createOrFind<T extends z.ZodType<{ id: string }>>(
  path: string,
  body: unknown,
  schema: T,
): Promise<string> {
  try {
    return (await api(path, { method: "POST", body, schema })).id;
  } catch (error) {
    if (error instanceof ApiError && error.code === "duplicate") {
      return DuplicateBody.parse(error.body).existingId;
    }
    throw error;
  }
}

/**
 * Saves a recipe from the editor. Whatever the cook made along the way is
 * created first, and only if the recipe still uses it: units and organizers
 * from the pickers, the foods confirmed at save, and the photos added. Then the
 * recipe is saved with those in place.
 */
export async function saveRecipe(request: SaveRequest): Promise<Recipe> {
  const { input } = request;
  const lines = input.ingredientSections.flatMap((section) => section.items);
  const organizerIds = new Set([...input.categoryIds, ...input.tagIds, ...input.toolIds]);
  const replaced = new Map<string, string>();

  for (const unit of request.pendingUnits) {
    if (lines.some((line) => line.unitId === unit.id)) {
      replaced.set(unit.id, await createOrFind("/units", { name: unit.name }, UnitEntry));
    }
  }
  for (const organizer of request.pendingOrganizers) {
    if (organizerIds.has(organizer.id)) {
      replaced.set(
        organizer.id,
        await createOrFind(
          "/organizers",
          { kind: organizer.kind, name: organizer.name },
          OrganizerEntry,
        ),
      );
    }
  }
  const foodIds = new Map<string, string>();
  for (const name of new Set(Object.values(request.newFoodByLine))) {
    foodIds.set(name, await createOrFind("/foods", { name }, FoodEntry));
  }

  const photos = await sendPhotos(request);

  const swap = (id: string) => replaced.get(id) ?? id;
  const body: RecipeInput = {
    ...input,
    // A made-it photo is never one of the recipe's: the editor has none, and the save names none.
    assets: request.assets?.flatMap((asset) =>
      asset.role === "made" ? [] : [{ id: photos.get(asset.id)?.id ?? asset.id, role: asset.role }],
    ),
    ingredientSections: input.ingredientSections.map((section) => ({
      ...section,
      items: section.items.map((line) => {
        const newFood = request.newFoodByLine[line.id];
        return {
          ...line,
          unitId: line.unitId === null ? null : swap(line.unitId),
          foodId: newFood === undefined ? line.foodId : (foodIds.get(newFood) ?? line.foodId),
        };
      }),
    })),
    categoryIds: input.categoryIds.map(swap),
    tagIds: input.tagIds.map(swap),
    toolIds: input.toolIds.map(swap),
  };

  return request.target.create
    ? api("/recipes", {
        method: "POST",
        body: { ...body, importJobId: request.target.importJobId ?? null },
        schema: Recipe,
      })
    : api(`/recipes/${request.target.id}`, {
        method: "PUT",
        body: { ...body, version: request.target.version },
        schema: Recipe,
      });
}

/** The recipe as it is now, when a save was refused because someone else saved first. Otherwise null. */
export function conflictOf(error: unknown): Recipe | null {
  if (error instanceof ApiError && error.code === "version_conflict") {
    return ConflictBody.safeParse(error.body).data?.current ?? null;
  }
  return null;
}

/**
 * Saves a recipe. Afterwards the lists, the use counts and the recipe itself
 * may all have changed, so everything the cache holds is fetched again.
 */
export function useSaveRecipe() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: saveRecipe,
    onSuccess: (recipe) => {
      queryClient.setQueryData(["recipes", "one", recipe.slug], recipe);
      return queryClient.invalidateQueries();
    },
    // Units, organizers or foods may have been created before the save failed.
    onError: () => queryClient.invalidateQueries({ queryKey: ["lists"] }),
  });
}
