import {
  CommentInput,
  type CommentListResponse,
  CookbookInput,
  type CookbookListResponse,
  CookbookUpdate,
  type DuplicateBody,
  Id,
  MadeItInput,
  type MadeItListResponse,
  MineInput,
} from "@recipeflare/schema";
import { type Context, Hono } from "hono";
import type { AppEnv } from "../auth/types";
import {
  addComment,
  addMade,
  type CollectionResult,
  createCookbook,
  deleteComment,
  deleteCookbook,
  deleteMade,
  listComments,
  listCookbooks,
  listMade,
  setMine,
  updateComment,
  updateCookbook,
  updateMade,
} from "../db/collections";
import { errorBody, invalid, jsonBody, notFound } from "../http";
import { removeAssetObjects } from "../media";

/**
 * The routes of what a household keeps beside its recipes (Phase 5 plan, §4).
 * Every handler has a member on its context.
 */

type Refusal = Exclude<CollectionResult<unknown>, { ok: true }>;

function refuse(c: Context, result: Refusal) {
  switch (result.reason) {
    case "forbidden":
      return c.json(errorBody("forbidden", "Only the one who wrote this may change it"), 403);
    case "duplicate": {
      const body: DuplicateBody = {
        ...errorBody("duplicate", "That name is already in use"),
        existingId: result.existingId,
      };
      return c.json(body, 409);
    }
    case "invalid":
      return invalid(c, result.issues);
    default:
      return notFound(c);
  }
}

/** The ID in the address, or null when it is not one. */
const idParam = (c: Context) => Id.safeParse(c.req.param("id")).data ?? null;

/** Deletes the files of photos whose rows have gone, after answering. */
function forget(c: Context<AppEnv>, assetIds: string[]): void {
  if (assetIds.length > 0) {
    c.executionCtx.waitUntil(
      removeAssetObjects(c.env.MEDIA, assetIds).catch((error) =>
        console.error("media: could not delete the files of removed photos", error),
      ),
    );
  }
}

/** Under `/api/v1/recipes/{id}`: the asking member's marks, a recipe's comments and its timeline. */
export const recipeCollectionRoutes = new Hono<AppEnv>()
  .put("/:id/mine", jsonBody(MineInput), async (c) => {
    const id = idParam(c);
    if (!id) {
      return notFound(c);
    }
    const result = await setMine(c.env.DB, id, c.get("member").id, c.req.valid("json"));
    return result.ok ? c.json(result.value) : refuse(c, result);
  })
  .get("/:id/comments", async (c) => {
    const id = idParam(c);
    const items = id ? await listComments(c.env.DB, id) : null;
    if (!items) {
      return notFound(c);
    }
    const body: CommentListResponse = { items };
    return c.json(body);
  })
  .post("/:id/comments", jsonBody(CommentInput), async (c) => {
    const id = idParam(c);
    if (!id) {
      return notFound(c);
    }
    const { text } = c.req.valid("json");
    const result = await addComment(c.env.DB, id, c.get("member").id, text);
    return result.ok ? c.json(result.value, 201) : refuse(c, result);
  })
  .get("/:id/made", async (c) => {
    const id = idParam(c);
    const items = id ? await listMade(c.env.DB, id) : null;
    if (!items) {
      return notFound(c);
    }
    const body: MadeItListResponse = { items };
    return c.json(body);
  })
  .post("/:id/made", jsonBody(MadeItInput), async (c) => {
    const id = idParam(c);
    if (!id) {
      return notFound(c);
    }
    const result = await addMade(c.env.DB, id, c.get("member").id, c.req.valid("json"));
    return result.ok ? c.json(result.value, 201) : refuse(c, result);
  });

/** `/api/v1/comments/{id}`: the writer changes a comment; the writer or the owner deletes it. */
export const commentRoutes = new Hono<AppEnv>()
  .put("/:id", jsonBody(CommentInput), async (c) => {
    const id = idParam(c);
    if (!id) {
      return notFound(c);
    }
    const result = await updateComment(c.env.DB, id, c.get("member"), c.req.valid("json").text);
    return result.ok ? c.json(result.value) : refuse(c, result);
  })
  .delete("/:id", async (c) => {
    const id = idParam(c);
    if (!id) {
      return notFound(c);
    }
    const result = await deleteComment(c.env.DB, id, c.get("member"));
    return result.ok ? c.body(null, 204) : refuse(c, result);
  });

/** `/api/v1/made/{id}`: the same rule for an entry of the timeline. */
export const madeRoutes = new Hono<AppEnv>()
  .put("/:id", jsonBody(MadeItInput), async (c) => {
    const id = idParam(c);
    if (!id) {
      return notFound(c);
    }
    const result = await updateMade(c.env.DB, id, c.get("member"), c.req.valid("json"));
    if (!result.ok) {
      return refuse(c, result);
    }
    forget(c, result.value.removedAssetIds);
    return c.json(result.value.entry);
  })
  .delete("/:id", async (c) => {
    const id = idParam(c);
    if (!id) {
      return notFound(c);
    }
    const result = await deleteMade(c.env.DB, id, c.get("member"));
    if (!result.ok) {
      return refuse(c, result);
    }
    forget(c, result.value.removedAssetIds);
    return c.body(null, 204);
  });

/** `/api/v1/cookbooks`: the household's saved searches. */
export const cookbookRoutes = new Hono<AppEnv>()
  .get("/", async (c) => {
    const body: CookbookListResponse = { items: await listCookbooks(c.env.DB) };
    return c.json(body);
  })
  .post("/", jsonBody(CookbookInput), async (c) => {
    const result = await createCookbook(c.env.DB, c.req.valid("json"), c.get("member").id);
    return result.ok ? c.json(result.value, 201) : refuse(c, result);
  })
  .put("/:id", jsonBody(CookbookUpdate), async (c) => {
    const id = idParam(c);
    if (!id) {
      return notFound(c);
    }
    const result = await updateCookbook(c.env.DB, id, c.req.valid("json"));
    return result.ok ? c.json(result.value) : refuse(c, result);
  })
  .delete("/:id", async (c) => {
    const id = idParam(c);
    return id && (await deleteCookbook(c.env.DB, id)) ? c.body(null, 204) : notFound(c);
  });
