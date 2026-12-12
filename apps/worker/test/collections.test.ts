import { env } from "cloudflare:workers";
import {
  Asset,
  CommentListResponse,
  Cookbook,
  CookbookListResponse,
  ErrorBody,
  MadeIt,
  MadeItListResponse,
  MineResponse,
  Recipe,
  RecipeComment,
  RecipeListResponse,
  recipeToUpdate,
} from "@recipeflare/schema";
import { fixtureFoods, fixtureMember, fixtureOrganizers } from "@recipeflare/schema/fixtures";
import { beforeAll, describe, expect, it } from "vitest";
import { setMine } from "../src/db/collections";
import { assetKey } from "../src/media";
import { countingDatabase, seedLists, signedIn } from "./helpers";

const db = env.DB;
/** The owner. */
const owner = signedIn(env, fixtureMember.email ?? "");
/** Another member of the household. */
const friend = signedIn(env, "friend@example.com");

beforeAll(async () => {
  await seedLists(db);
  // Signing in once makes the friend a member.
  expect((await friend.get("/me")).status).toBe(200);
});

const PNG = Uint8Array.from(
  atob(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  ),
  (character) => character.charCodeAt(0),
);

const errorOf = async (response: Response) => ErrorBody.parse(await response.json()).error;
const stored = async (id: string) => (await env.MEDIA.head(assetKey(id, "original"))) !== null;

let made = 0;
async function recipe(title = `Collected Dish ${++made}`, extra: object = {}): Promise<Recipe> {
  const response = await owner.post("/recipes", { title, ...extra });
  expect(response.status).toBe(201);
  return Recipe.parse(await response.json());
}
async function read(api: typeof owner, id: string): Promise<Recipe> {
  const response = await api.get(`/recipes/${id}`);
  expect(response.status).toBe(200);
  return Recipe.parse(await response.json());
}
async function mark(api: typeof owner, id: string, body: object): Promise<MineResponse> {
  const response = await api.put(`/recipes/${id}/mine`, body);
  expect(response.status).toBe(200);
  return MineResponse.parse(await response.json());
}
async function photo(role = "made"): Promise<Asset> {
  const response = await owner.upload(`/assets?role=${role}`, PNG, "image/png");
  expect(response.status).toBe(201);
  return Asset.parse(await response.json());
}
async function madeIt(api: typeof owner, id: string, body: object): Promise<MadeIt> {
  const response = await api.post(`/recipes/${id}/made`, body);
  expect(response.status).toBe(201);
  return MadeIt.parse(await response.json());
}
const count = async (sql: string, ...values: unknown[]) =>
  (
    (await db
      .prepare(sql)
      .bind(...values)
      .first<{ n: number }>()) ?? { n: 0 }
  ).n;

describe("favourites and ratings", () => {
  it("are each member's own, and the average counts every member", async () => {
    const dish = await recipe();

    expect(await mark(owner, dish.id, { favourite: true, rating: 5 })).toEqual({
      mine: { favourite: true, rating: 5 },
      ratings: { average: 5, count: 1 },
    });
    expect(await mark(friend, dish.id, { rating: 2 })).toEqual({
      mine: { favourite: false, rating: 2 },
      ratings: { average: 3.5, count: 2 },
    });

    expect(await read(owner, dish.id)).toMatchObject({
      mine: { favourite: true, rating: 5 },
      ratings: { average: 3.5, count: 2 },
    });
    expect(await read(friend, dish.id)).toMatchObject({
      mine: { favourite: false, rating: 2 },
      ratings: { average: 3.5, count: 2 },
    });
  });

  it("change only what is sent, and a null rating takes one away", async () => {
    const dish = await recipe();
    await mark(owner, dish.id, { favourite: true, rating: 4 });

    expect((await mark(owner, dish.id, { favourite: false })).mine).toEqual({
      favourite: false,
      rating: 4,
    });
    expect(await mark(owner, dish.id, { rating: null })).toEqual({
      mine: { favourite: false, rating: null },
      ratings: { average: null, count: 0 },
    });
  });

  it("keep the average to one decimal place", async () => {
    const dish = await recipe();
    await mark(owner, dish.id, { rating: 5 });
    await mark(friend, dish.id, { rating: 4 });
    const third = signedIn(env, "third@example.com");
    expect((await mark(third, dish.id, { rating: 4 })).ratings).toEqual({
      average: 4.3,
      count: 3,
    });
  });

  it("do not raise the version or touch the recipe, and a save leaves them as they were", async () => {
    const dish = await recipe();
    await mark(owner, dish.id, { favourite: true, rating: 3 });

    const after = await read(owner, dish.id);
    expect(after.version).toBe(dish.version);
    expect(after.updatedAt).toBe(dish.updatedAt);

    const response = await owner.put(`/recipes/${dish.id}`, {
      ...recipeToUpdate(after),
      title: `${dish.title} Again`,
    });
    expect(response.status).toBe(200);
    const saved = Recipe.parse(await response.json());
    expect(saved.version).toBe(dish.version + 1);
    expect(saved.mine).toEqual({ favourite: true, rating: 3 });
  });

  it("are set in one batch", async () => {
    const dish = await recipe();
    const counted = countingDatabase(db);
    const result = await setMine(counted.db, dish.id, fixtureMember.id, { favourite: true });
    expect(result.ok).toBe(true);
    expect(counted.counts()).toEqual({ batches: 1, statementsOutsideABatch: 0 });
  });

  it("refuse a recipe that is not there, an empty change and a rating out of range", async () => {
    const dish = await recipe();
    expect(
      (await owner.put(`/recipes/0193b6a0-0000-7000-8000-000000000000/mine`, { favourite: true }))
        .status,
    ).toBe(404);
    expect((await owner.put(`/recipes/not-an-id/mine`, { favourite: true })).status).toBe(404);
    expect((await owner.put(`/recipes/${dish.id}/mine`, {})).status).toBe(400);
    expect((await owner.put(`/recipes/${dish.id}/mine`, { rating: 6 })).status).toBe(400);
    expect((await owner.put(`/recipes/${dish.id}/mine`, { rating: 0 })).status).toBe(400);
  });

  it("cannot be sent with a recipe's save", async () => {
    const dish = await recipe();
    const response = await owner.put(`/recipes/${dish.id}`, {
      ...recipeToUpdate(dish),
      mine: { favourite: true, rating: 5 },
    });
    // Not part of the input: what the save sends of them is not read.
    expect(response.status).toBe(200);
    expect(Recipe.parse(await response.json()).mine).toEqual({ favourite: false, rating: null });
  });
});

describe("the list", () => {
  it("shows the asking member's marks and the household's on each row", async () => {
    const dish = await recipe("Listed Marks Pie");
    await mark(owner, dish.id, { favourite: true, rating: 4 });
    await mark(friend, dish.id, { rating: 2 });
    await madeIt(owner, dish.id, { madeOn: "2026-12-01" });

    const ownList = RecipeListResponse.parse(
      await (await owner.get("/recipes?q=Listed%20Marks")).json(),
    );
    expect(ownList.items[0]).toMatchObject({
      id: dish.id,
      mine: { favourite: true, rating: 4 },
      ratings: { average: 3, count: 2 },
      lastMade: "2026-12-01",
    });
    const theirs = RecipeListResponse.parse(
      await (await friend.get("/recipes?q=Listed%20Marks")).json(),
    );
    expect(theirs.items[0]?.mine).toEqual({ favourite: false, rating: 2 });
  });

  it("filters by favourites and by rating, and sorts by rating and by last made, with paging", async () => {
    const [low, high, none, middle] = [
      await recipe("Ranked Low"),
      await recipe("Ranked High"),
      await recipe("Ranked None"),
      await recipe("Ranked Middle"),
    ];
    await mark(owner, low.id, { rating: 1, favourite: true });
    await mark(owner, high.id, { rating: 5 });
    await mark(friend, middle.id, { rating: 3, favourite: true });
    await madeIt(owner, low.id, { madeOn: "2026-11-02" });
    await madeIt(friend, low.id, { madeOn: "2026-12-10" });
    await madeIt(owner, middle.id, { madeOn: "2026-12-05" });

    const titles = async (api: typeof owner, query: string) =>
      RecipeListResponse.parse(await (await api.get(`/recipes?q=Ranked&${query}`)).json());

    // Favourites are the asking member's.
    expect((await titles(owner, "favourites=1")).items.map((r) => r.id)).toEqual([low.id]);
    expect((await titles(friend, "favourites=true")).items.map((r) => r.id)).toEqual([middle.id]);

    // The household's average.
    expect((await titles(owner, "minRating=3&sort=rating")).items.map((r) => r.id)).toEqual([
      high.id,
      middle.id,
    ]);

    // Unrated and never made come last.
    expect((await titles(owner, "sort=rating")).items.map((r) => r.id)).toEqual([
      high.id,
      middle.id,
      low.id,
      none.id,
    ]);
    expect((await titles(owner, "sort=lastMade")).items.map((r) => r.id)).toEqual([
      low.id,
      middle.id,
      // The two never made, by title.
      high.id,
      none.id,
    ]);

    const second = await titles(owner, "sort=rating&perPage=2&page=2");
    expect(second.total).toBe(4);
    expect(second.items.map((r) => r.id)).toEqual([low.id, none.id]);
  });

  it("refuses a rating filter out of range", async () => {
    expect((await owner.get("/recipes?minRating=9")).status).toBe(400);
  });
});

describe("comments", () => {
  it("are listed oldest first, with the writer's name and never an email", async () => {
    const dish = await recipe();
    expect(
      (await owner.post(`/recipes/${dish.id}/comments`, { text: "  Less sugar next time " }))
        .status,
    ).toBe(201);
    expect(
      (await friend.post(`/recipes/${dish.id}/comments`, { text: "Good with cream" })).status,
    ).toBe(201);

    const response = await friend.get(`/recipes/${dish.id}/comments`);
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(JSON.stringify(body)).not.toContain("@example.com");
    const { items } = CommentListResponse.parse(body);
    expect(items.map((c) => c.text)).toEqual(["Less sugar next time", "Good with cream"]);
    expect(items[0]?.member).toEqual({
      id: fixtureMember.id,
      displayName: fixtureMember.displayName,
    });
  });

  it("are changed only by their writer", async () => {
    const dish = await recipe();
    const written = RecipeComment.parse(
      await (await friend.post(`/recipes/${dish.id}/comments`, { text: "Too salty" })).json(),
    );

    const byOwner = await owner.put(`/comments/${written.id}`, { text: "Just right" });
    expect(byOwner.status).toBe(403);
    expect((await errorOf(byOwner)).code).toBe("forbidden");

    const byWriter = await friend.put(`/comments/${written.id}`, { text: "A little salty" });
    expect(byWriter.status).toBe(200);
    expect(RecipeComment.parse(await byWriter.json()).text).toBe("A little salty");
  });

  it("are deleted by their writer or by the owner, and by nobody else", async () => {
    const dish = await recipe();
    const post = async (api: typeof owner, text: string) =>
      RecipeComment.parse(await (await api.post(`/recipes/${dish.id}/comments`, { text })).json());
    const ownersComment = await post(owner, "The owner's");
    const friendsComment = await post(friend, "The friend's");
    const friendsOther = await post(friend, "The friend's other");

    expect((await friend.delete(`/comments/${ownersComment.id}`)).status).toBe(403);
    expect((await friend.delete(`/comments/${friendsComment.id}`)).status).toBe(204);
    expect((await owner.delete(`/comments/${friendsOther.id}`)).status).toBe(204);
    expect((await owner.delete(`/comments/${friendsOther.id}`)).status).toBe(404);

    const { items } = CommentListResponse.parse(
      await (await owner.get(`/recipes/${dish.id}/comments`)).json(),
    );
    expect(items.map((c) => c.id)).toEqual([ownersComment.id]);
  });

  it("refuse an empty comment, a long one, and a recipe that is not there", async () => {
    const dish = await recipe();
    expect((await owner.post(`/recipes/${dish.id}/comments`, { text: "   " })).status).toBe(400);
    expect(
      (await owner.post(`/recipes/${dish.id}/comments`, { text: "x".repeat(2001) })).status,
    ).toBe(400);
    const missing = "0193b6a0-0000-7000-8000-000000000001";
    expect((await owner.post(`/recipes/${missing}/comments`, { text: "Hello" })).status).toBe(404);
    expect((await owner.get(`/recipes/${missing}/comments`)).status).toBe(404);
  });

  it("do not raise the recipe's version", async () => {
    const dish = await recipe();
    await owner.post(`/recipes/${dish.id}/comments`, { text: "Noted" });
    expect((await read(owner, dish.id)).version).toBe(dish.version);
  });
});

describe("the made-it timeline", () => {
  it("lists entries newest first, and the recipe says when it was last made", async () => {
    const dish = await recipe();
    await madeIt(owner, dish.id, { madeOn: "2026-10-01", note: "First go" });
    await madeIt(friend, dish.id, { madeOn: "2026-12-11" });
    await madeIt(owner, dish.id, { madeOn: "2026-11-15" });

    const { items } = MadeItListResponse.parse(
      await (await owner.get(`/recipes/${dish.id}/made`)).json(),
    );
    expect(items.map((e) => e.madeOn)).toEqual(["2026-12-11", "2026-11-15", "2026-10-01"]);
    expect(items[2]).toMatchObject({ note: "First go", photo: null });
    expect(items[0]?.member.displayName).not.toContain("@");

    const after = await read(owner, dish.id);
    expect(after.lastMade).toBe("2026-12-11");
    expect(after.version).toBe(dish.version);
  });

  it("refuses a day that is not one", async () => {
    const dish = await recipe();
    expect((await owner.post(`/recipes/${dish.id}/made`, { madeOn: "2026-02-30" })).status).toBe(
      400,
    );
    expect((await owner.post(`/recipes/${dish.id}/made`, { madeOn: "yesterday" })).status).toBe(
      400,
    );
  });

  it("attaches a photo of the dish, which is not one of the recipe's photos", async () => {
    const dish = await recipe();
    const picture = await photo();
    const entry = await madeIt(owner, dish.id, { madeOn: "2026-12-12", photoId: picture.id });
    expect(entry.photo).toMatchObject({ id: picture.id, role: "made" });

    const after = await read(owner, dish.id);
    expect(after.assets).toEqual([]);
  });

  it("is left alone by a recipe's save, which may not name its photo", async () => {
    const recipePhoto = await photo("photo");
    const dish = await recipe(undefined, { assets: [{ id: recipePhoto.id, role: "photo" }] });
    const picture = await photo();
    await madeIt(owner, dish.id, { madeOn: "2026-12-12", photoId: picture.id });

    // A save that sends no photos removes the recipe's own, and not the dish's.
    const saved = await owner.put(`/recipes/${dish.id}`, { ...recipeToUpdate(dish), assets: [] });
    expect(saved.status).toBe(200);
    await owner.settled();
    expect(await stored(recipePhoto.id)).toBe(false);
    expect(await stored(picture.id)).toBe(true);
    const { items } = MadeItListResponse.parse(
      await (await owner.get(`/recipes/${dish.id}/made`)).json(),
    );
    expect(items[0]?.photo?.id).toBe(picture.id);

    // Nor can a save take it as one of the recipe's.
    const current = await read(owner, dish.id);
    const taking = await owner.put(`/recipes/${dish.id}`, {
      ...recipeToUpdate(current),
      assets: [{ id: picture.id, role: "made" }],
    });
    expect(taking.status).toBe(400);
    const asPhoto = await owner.put(`/recipes/${dish.id}`, {
      ...recipeToUpdate(current),
      assets: [{ id: picture.id, role: "photo" }],
    });
    expect(asPhoto.status).toBe(400);
    expect((await read(owner, dish.id)).assets).toEqual([]);
  });

  it("will not take a photo that is not of a dish, or that another entry has", async () => {
    const dish = await recipe();
    const notADish = await photo("photo");
    const refused = await owner.post(`/recipes/${dish.id}/made`, {
      madeOn: "2026-12-12",
      photoId: notADish.id,
    });
    expect(refused.status).toBe(400);
    expect((await errorOf(refused)).issues?.[0]?.path).toEqual(["photoId"]);

    const picture = await photo();
    await madeIt(owner, dish.id, { madeOn: "2026-12-12", photoId: picture.id });
    const twice = await owner.post(`/recipes/${dish.id}/made`, {
      madeOn: "2026-12-12",
      photoId: picture.id,
    });
    expect(twice.status).toBe(400);
    expect(await count("SELECT COUNT(*) AS n FROM made_it WHERE recipe_id = ?", dish.id)).toBe(1);
  });

  it("is changed only by the one who made the entry, and a photo let go of is deleted", async () => {
    const dish = await recipe();
    const first = await photo();
    const entry = await madeIt(friend, dish.id, { madeOn: "2026-12-01", photoId: first.id });

    const byOwner = await owner.put(`/made/${entry.id}`, { madeOn: "2026-12-02" });
    expect(byOwner.status).toBe(403);

    const second = await photo();
    const changed = await friend.put(`/made/${entry.id}`, {
      madeOn: "2026-12-02",
      note: "Doubled it",
      photoId: second.id,
    });
    expect(changed.status).toBe(200);
    expect(MadeIt.parse(await changed.json())).toMatchObject({
      madeOn: "2026-12-02",
      note: "Doubled it",
      photo: { id: second.id },
    });
    await friend.settled();
    expect(await stored(first.id)).toBe(false);
    expect(await count("SELECT COUNT(*) AS n FROM assets WHERE id = ?", first.id)).toBe(0);

    // Sending the same photo keeps it; sending none lets it go.
    expect(
      MadeIt.parse(
        await (
          await friend.put(`/made/${entry.id}`, { madeOn: "2026-12-02", photoId: second.id })
        ).json(),
      ).photo?.id,
    ).toBe(second.id);
    expect(
      MadeIt.parse(await (await friend.put(`/made/${entry.id}`, { madeOn: "2026-12-02" })).json())
        .photo,
    ).toBeNull();
    await friend.settled();
    expect(await stored(second.id)).toBe(false);
  });

  it("is deleted by the one who made the entry or by the owner, photo and all", async () => {
    const dish = await recipe();
    const picture = await photo();
    const friends = await madeIt(friend, dish.id, { madeOn: "2026-12-03", photoId: picture.id });
    const owners = await madeIt(owner, dish.id, { madeOn: "2026-12-04" });

    expect((await friend.delete(`/made/${owners.id}`)).status).toBe(403);
    expect((await owner.delete(`/made/${friends.id}`)).status).toBe(204);
    await owner.settled();
    expect(await stored(picture.id)).toBe(false);
    expect(await count("SELECT COUNT(*) AS n FROM assets WHERE id = ?", picture.id)).toBe(0);
    expect((await read(owner, dish.id)).lastMade).toBe("2026-12-04");
  });
});

describe("deleting a recipe", () => {
  it("removes its comments, its timeline, everyone's marks and the photos of the dish", async () => {
    const dish = await recipe();
    const picture = await photo();
    await mark(owner, dish.id, { favourite: true, rating: 4 });
    await mark(friend, dish.id, { rating: 2 });
    await owner.post(`/recipes/${dish.id}/comments`, { text: "Gone soon" });
    await madeIt(friend, dish.id, { madeOn: "2026-12-05", photoId: picture.id });

    expect((await owner.delete(`/recipes/${dish.id}`)).status).toBe(204);
    await owner.settled();

    for (const table of ["member_recipes", "recipe_comments", "made_it", "assets"]) {
      expect(await count(`SELECT COUNT(*) AS n FROM ${table} WHERE recipe_id = ?`, dish.id)).toBe(
        0,
      );
    }
    expect(await stored(picture.id)).toBe(false);
  });
});

describe("cookbooks", () => {
  const tag = fixtureOrganizers.find((o) => o.kind === "tag");
  const tool = fixtureOrganizers.find((o) => o.kind === "tool");
  const category = fixtureOrganizers.find((o) => o.kind === "category");
  const food = fixtureFoods[0];

  async function create(api: typeof owner, name: string, search: object = {}): Promise<Cookbook> {
    const response = await api.post("/cookbooks", { name, search });
    expect(response.status).toBe(201);
    return Cookbook.parse(await response.json());
  }
  const list = async () =>
    CookbookListResponse.parse(await (await owner.get("/cookbooks")).json()).items;

  it("keep a search by what it names, as each is called now", async () => {
    const book = await create(friend, "Weeknight", {
      q: "quick",
      categoryId: category?.id,
      tagIds: [tag?.id, tag?.id],
      toolIds: [tool?.id],
      foodIds: [food?.id],
      favourites: true,
      minRating: 4,
      sort: "rating",
    });
    expect(book).toMatchObject({
      name: "Weeknight",
      slug: "weeknight",
      lost: [],
      search: {
        q: "quick",
        category: { id: category?.id, name: category?.name, slug: category?.slug },
        tags: [{ id: tag?.id, name: tag?.name, slug: tag?.slug }],
        tools: [{ id: tool?.id }],
        foods: [{ id: food?.id, name: food?.name }],
        favourites: true,
        minRating: 4,
        sort: "rating",
      },
    });
    expect((await list()).find((b) => b.id === book.id)).toEqual(book);
  });

  it("refuse a name that is taken, and what the household does not have", async () => {
    const book = await create(owner, "Soups");
    const taken = await owner.post("/cookbooks", { name: "soups!", search: {} });
    expect(taken.status).toBe(409);
    expect(((await taken.json()) as { existingId: string }).existingId).toBe(book.id);

    const wrong = await owner.post("/cookbooks", {
      name: "Wrong Kind",
      search: { categoryId: tag?.id, tagIds: ["0193b6a0-0000-7000-8000-000000000002"] },
    });
    expect(wrong.status).toBe(400);
    expect((await errorOf(wrong)).issues?.map((i) => i.path.join("."))).toEqual([
      "search.categoryId",
      "search.tagIds.0",
    ]);
  });

  it("follow a renamed tag, and say what they lost when one is deleted", async () => {
    const created = await owner.post("/organizers", { kind: "tag", name: "Fleeting" });
    const fleeting = (await created.json()) as { id: string };
    const kept = await owner.post("/organizers", { kind: "tag", name: "Lasting" });
    const lasting = (await kept.json()) as { id: string };
    const book = await create(owner, "Mixed Tags", { tagIds: [fleeting.id, lasting.id] });

    expect((await owner.put(`/organizers/${lasting.id}`, { name: "Long Lasting" })).status).toBe(
      200,
    );
    expect((await owner.delete(`/organizers/${fleeting.id}`)).status).toBe(204);

    const now = (await list()).find((b) => b.id === book.id);
    expect(now?.search.tags.map((t) => t.name)).toEqual(["Long Lasting"]);
    expect(now?.lost).toEqual(["Fleeting"]);
  });

  it("are kept in order, numbered again when one moves", async () => {
    const before = (await list()).map((b) => b.id);
    const a = await create(owner, "Order A");
    const b = await create(owner, "Order B");
    const c = await create(owner, "Order C");
    expect((await list()).map((x) => x.id)).toEqual([...before, a.id, b.id, c.id]);

    const moved = await owner.put(`/cookbooks/${c.id}`, {
      name: "Order C",
      search: {},
      position: 0,
    });
    expect(moved.status).toBe(200);
    expect(Cookbook.parse(await moved.json()).position).toBe(0);
    const order = await list();
    expect(order.map((x) => x.id)).toEqual([c.id, ...before, a.id, b.id]);
    expect(order.map((x) => x.position)).toEqual(order.map((_, index) => index));

    // A place past the end is the end.
    await owner.put(`/cookbooks/${c.id}`, { name: "Order C Renamed", search: {}, position: 99 });
    const last = (await list()).at(-1);
    expect(last).toMatchObject({ id: c.id, name: "Order C Renamed", slug: "order-c-renamed" });
  });

  it("are deleted, and their recipes are not", async () => {
    const dish = await recipe("Cookbook Survivor");
    const book = await create(owner, "Short Lived", { q: "Survivor" });
    expect((await owner.delete(`/cookbooks/${book.id}`)).status).toBe(204);
    expect((await owner.delete(`/cookbooks/${book.id}`)).status).toBe(404);
    expect(
      (await owner.put(`/cookbooks/${book.id}`, { name: "Back", search: {}, position: 0 })).status,
    ).toBe(404);
    expect((await read(owner, dish.id)).id).toBe(dish.id);
  });
});
